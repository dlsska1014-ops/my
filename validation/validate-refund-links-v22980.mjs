// V22.9.123 통합(2026-11-14, 재방문 장치 1차를 V22.9.122 위에 올리고 판 이름을 올림): 판 이름을 올리기 전의 번들(이름 V22.9.122)에서 이 검사가
// 지문 = V22.9.122 값으로 두 모드 모두 통과함을 먼저 확인했다(등록 검사 전체 병렬 실행, review-artifacts/prelaunch-sweep-2026-11-14/mine/runall.mjs).
// 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지는 그대로다(이 스크립트가 대조).
// 카카오 기록 저장 답의 한 줄·요약 단추·고정 안내는 지문 화면에 닿지 않는다.
// V22.9.122 통합(2026-11-14, 출시 전 점검 수정을 V22.9.121 위에 모으고 판 이름을 올림): 판 이름을 올리기 전의 통합 번들(이름 V22.9.121)에서 이 검사가
// 지문 = V22.9.121 값으로 두 모드 모두 통과함을 먼저 확인했다(등록 검사 전체 병렬 실행, review-artifacts/prelaunch-sweep-2026-11-14/mine/runall.mjs).
// 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지는 그대로다(이 스크립트가 대조).
// 카드 승인 문자·알림 문자 안전망·금액 칸·로그인 확인 안내·말일 정기 규칙·카카오 명령 수정은 지문 화면에 닿지 않는다.
// V22.9.121 통합(2026-11-13, 후원자 식별·옮기기·포인트 색을 V22.9.120 위에 모으고 판 이름을 올림): 지금 이 검사(지문 = V22.9.120 값)를 해시 입력에서 판 이름만 앞 판으로
// 되돌려 돌리면 251·268개가 모두 통과함을 먼저 확인했다(review-artifacts/v121-supporter-id-2026-11-13/scratch/refund-compare.txt).
// 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// 회원 번호 카드·관리자 목록·후원자 포인트 색 쿠키·합치기 뒤 설정 옮기기는 지문 화면에 닿지 않는다.
// V22.9.120 통합(2026-11-12, 카카오 입력 안전망을 V22.9.119 위에 모으고 판 이름을 올림): 지금 이 검사(지문 = V22.9.119 값)를 해시 입력에서 판 이름만 앞 판으로
// 되돌려 돌리면 251·268개가 모두 통과함을 먼저 확인했다(review-artifacts/v120-kakao-input-guards-2026-11-12/claude-checks.md).
// 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// 카카오 안전망·거절 답 예시·방 참여 이벤트 변경은 지문 화면에 닿지 않는다.
// V22.9.119 통합(2026-11-12, numbers·ops 를 V22.9.118 위에 모으고 판 이름을 올림): 지금 이 검사(지문 = V22.9.118 값 + 아래 homePrev)를 해시 입력에서 판 이름만 앞 판으로
// 되돌려 돌리면 251·268개가 모두 통과하고, 판 이름과 아래 N-13 말을 함께 되돌리면 homePrev 도 V22.9.118 값 43ad9302… 그대로임을 먼저 확인했다
// (review-artifacts/v119-report-numbers-2026-11-12/claude-checks.md). 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다.
// ops 변경(카카오 답·DB 호출 예산·예약 실행 기록)은 지문 화면에 닿지 않는다.
// V22.9.119(2026-11-12, 리포트 숫자·문장 맞추기 N-13): 지난달 홈(homePrev, 9월)의 ‘가장 많이 쓴 곳이고 이번 달 지출의’ 가 ‘9월 지출의’ 로 바뀌었다. 해시 입력에서
// 그 말만 되돌리면 옛 값 43ad9302… 그대로임을 먼저 확인했고, 그 뒤 --print-golden 으로 homePrev 한 값만 다시 얻었다. 나머지 24개는 그대로다.
// M-7 소비 분석 요약 칸 라벨은 그릴 때의 오늘 기준이 되어, 그 줄만 시계를 이 장면의 오늘(TODAY)로 고정하고 예전 단언(‘이번 달 지출 · …’) 그대로 둔다.
// V22.9.118 통합(2026-11-12, copy·ui·security 를 모으고 판 이름을 올림): 바탕 9a646eb 의 이 검사(옛 지문)를 해시 입력에서 판 이름만 앞 판으로 되돌리고, 통합 번들에서 위 ui 네 변경만
// 옛 모양으로 되돌려 돌리면 251·268개가 모두 통과함을 먼저 확인했고(review-artifacts/v118-site-review-fixes-2026-11-12/claude-checks.md, 화면 원문 전후 대조 refund-textdiff.txt),
// 그 뒤 --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. copy·security 변경은 지문 화면에 닿지 않는다.
// V22.9.118 ui(2026-11-12, 입력칸 16px·백업 날짜 기준 문구·정산 공유 문구·정산 방식 이름): 머리말에 좁은 화면 입력칸 16px 규칙(abInputZoomStyle)이 붙고 백업 화면 선택지·설명이 바뀌었다.
// 해시 입력에서 그 넷(U-6 규칙·U-9 선택지와 설명·U-13 이름·U-5 초대 줄)을 옛 모양으로 되돌린 번들로 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고(review-artifacts/v118-v119-improvements-2026-11-12/scratch/ui/refund-reverse-check.txt),
// 그 뒤 --print-golden 으로 budgets·budgetAlerts·reports·reportsWeek·backupPage·candidate 여섯 값을 다시 얻었다. 나머지는 그대로다.
// V22.9.117(2026-11-10, 계정 잇기 확인·확인 화면 배치): 지문 화면에는 판 이름만 바뀌었다. 해시 입력에서 판 이름을 V22.9.116 으로 되돌리면 옛 값 그대로
// 268개가 모두 통과함을 먼저 확인했고(review-artifacts/v117-account-link-2026-11-10/claude-checks.md), 그 뒤 analysis·backupFull·backupMonth 세 값을 다시 얻었다.
// V22.9.116(2026-11-10, 카카오 ‘방금’ 대상·무지출일 한 규칙): 소비 분석 자료에 가계부 만든 날 칸("started")과 정기 자동 기록 줄의 8번째 칸이 더해졌다. 해시 입력에서
// 판 이름을 V22.9.115 로 되돌리고 그 새 칸을 빼면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고(started 5번 뺌, 이 픽스처 달에는 정기 자동 기록 줄이 없어 8번째 칸 0번;
// review-artifacts/v116-prelaunch-p1-2026-11-10/claude-checks.md), 그 뒤 --print-golden 으로 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.115(2026-11-09, 단톡방 호출 참여·첫 호출자 소유자·소유자 양도): 카카오 스킬·참여자 화면·공개 안내만 바꾼 번들에서 판 이름을 V22.9.114 로 두면 옛 값 그대로 251/268/83 이 모두 통과함을 먼저
// 확인했고(review-artifacts/v115-room-join-2026-11-09/claude-checks.md), 그 뒤 --print-golden 으로 판 이름만 바뀐 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.114(2026-11-09, 동의 체크 칸·홈 동의 팝업 → 약관 안내 한 줄·홈 안내 띠): 로그인·시작 화면·공개 띠·홈 띠·방침 문구를 바꾼 번들에서 판 이름을 V22.9.113 으로 두면
// 옛 값 그대로 251/268/83 이 모두 통과함을 먼저 확인했고(review-artifacts/v114-terms-notice-2026-11-09/claude-checks.md; 환불 지문 화면은 ab_cs 쿠키가 없어 띠가 붙지 않는다),
// 그 뒤 --print-golden 으로 판 이름만 바뀐 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.108(2026-11-07, 광고 허용 목록 53쪽·FAQ 이용료 문장 삭제): 공개 문구·허용 목록만 바꾼 번들에서 판 이름을 V22.9.107 로 두면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고
// (review-artifacts/v108-ads-scope-2026-11-07/claude-checks.md), 그 뒤 --print-golden 으로 판 이름만 바뀐 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.107(2026-11-07, 광고 검토 후속): 공개 글·계산표·광고 게이트만 바꾼 번들에서 판 이름을 V22.9.106 으로 두면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고
// (review-artifacts/v107-ads-review-fixes-2026-11-07/claude-checks.md), 그 뒤 --print-golden 으로 판 이름만 바뀐 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.106: the final public-content/worksheet changes passed all 268 checks with APP_VERSION V105.
// Bumping only APP_VERSION changes analysis, backupFull and backupMonth; the other 22 goldens remain identical.
// Evidence: ads-approval-audit-2026-11-05/app-refund-before-version.log and app-refund-version106-golden.log.
// V22.9.102(2026-11-05, UI 수정): 꺼짐 화면의 홈 셋은 필터 블록만(머리 ‘찾기·거르기’ → ‘필터’, 검색 칸 안내·aria-label, 빠른 검색 칸 #v8Search 제거,
// ‘검색 적용’ → ‘필터 적용’, ‘필터 초기화’ → ‘초기화’, 세부 접기 이름), 분석·백업 둘은 판 이름만 바뀐다. 같은 픽스처·시계로 base(0fa07a0) 번들과 현재 번들의
// 세 화면을 조각 단위로 대조해 뺀 6·더한 5 조각이 모두 필터 블록임을 확인한 뒤(review-artifacts/v102-ui-fixes-2026-11-05/refund-compare.txt)
// --print-golden 으로 home·homeTrend·homePrev·analysis·backupFull·backupMonth 를 다시 얻었다. 나머지 값은 그대로다.
// V22.9.101: replacing only APP_VERSION in hash inputs with V100 passes all 268 checks.
// Evidence: review-artifacts/v101-b0-identity-defer-2026-11-04/refund-version-control.log.
// V22.9.100: replacing only APP_VERSION in hash inputs with V99 passes all 268 checks.
// Evidence: review-artifacts/v100-k1-db-calls-2026-11-04/refund-version-control.log.
// V22.9.80 환불 연결 후속 검사(기능 플래그 REFUND_LINKS_ENABLED, 기본 꺼짐).
//   T-11  가계부를 지우면 ‘수입으로 두기’ 목록(accountbook_settings 'refund_review_kept:<가계부>')도 지우는 트리거를 검토용 적용 SQL 에 더했다.
//   T-12  연결 보호 트리거(refund_link_guard_v22979)에 막힌 수정: 카카오·웹·관리자·API 가 이유(종류·금액·환급 분류·날짜)를 알리고,
//         일괄 수정은 막힌 기록만 빼고 나머지를 고친 뒤 몇 건을 뺐는지 알린다.
//   T-13  전체 기간 JSON 백업은 연결(거래 id 쌍)을 담고, 복구 후보 화면·CSV 백업 화면·카카오 삭제/복구 답장은 연결을 되살리지 않는다고 알린다.
//   T-40  정산 완료 이력의 ‘완료일’을 UTC 앞 10글자가 아니라 한국 날짜로 보인다(통합 때 더함).
//   M-7   연결한 환불을 홈·예산·예산 알림·리포트·소비 분석·카카오 요약·남은예산에서 뺀다(환급 날짜의 달, 원지출 분류). 홈 조회는 9회 그대로다.
// 플래그가 꺼져 있으면 화면·답장·파일이 이 묶음을 넣기 전 트리와 바이트 단위로 같아야 한다. FLAG_OFF_GOLDEN 은 V22.9.80 통합 때 이 묶음 바로 전
// 트리(86a43b9 — V22.9.79 위에 다크·입력 해석·역할 표시·데이터 묶음과 자산 주소·판 이름)에서 이 파일을 `--print-golden` 으로 돌려 얻은 값이다
// (묶음을 만들 때는 V22.9.79(29ee7cc) 트리 값이었다. 시계 2026-10-15 KST 고정. 실제 시계가 들어가는 칸 — 백업 exported_at·복구 버퍼 expires_at — 은 빼고
// 비교한다). 연결 표의 내장 조회·트리거·일괄 수정 RPC·기록 삭제의 CASCADE 는 메모리 흉내다(운영 DB 에는 아직 없다, 실행 금지 SQL).
// V22.9.81 통합(2026-10-27)에서 통합 트리로 다시 얻었다. 그 전에 76ea594(V22.9.80) 트리의 같은 화면과 글자 단위로 비교했고, 다른 것은 다른 묶음의
// 변경뿐이었다: 자산 주소 v22981, U-7 의 ` data-ab-pick="1"`, U-17 옛 관리자 CSS(669바이트), U-19 옛 관리자 오류 문장, U-18 일괄 수정 msg 코드. 판 이름(APP_VERSION 값)이 analysis·backupFull·backupMonth 에 들어간다.
// V22.9.81 환불 묶음(U-26·U-27)은 꺼짐 화면을 바꾸지 않는다.
// V22.9.82(2026-10-27): 판 이름만 바뀌어 analysis·backupFull·backupMonth 세 값을 다시 얻었다. 판 이름을 V22.9.81 값으로 잠시 되돌린 같은 트리에서는
// 옛 세 값 그대로 268개가 모두 통과함을 먼저 확인했다(이용 현황 묶음은 이 화면들을 바꾸지 않는다).
// V22.9.83(2026-10-28): 화면 정리 1차(사이드바 묶음·하단 탭·소비 분석 보기 탭·탭 제목·자산 주소 v22983·판 이름)로 웹 화면 13개(home·homeTrend·homePrev·
// budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate·legacyErr) 값을 --print-golden 으로 다시 얻었다.
// 카카오 답장·API·알림·되돌리기 값 12개는 그대로다(이 판은 웹 화면만 바꾼다). 꺼짐 변형이 모두 같은 값이라는 검사는 그대로 돈다.
// V22.9.84(2026-10-28): 디자인 보강 1단계는 홈 HTML 마크업을 바꾸지 않고 1년 캐시 자산 다섯 개의 주소(v22984)와 판 이름만 바꾼다.
// 이 파일의 해시 입력에서 그 주소·판 이름을 V22.9.83 값으로 바꿔 돌리면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고,
// 그 뒤 --print-golden 으로 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)를 다시 얻었다.
// V22.9.85(2026-10-28): 디자인 보강 2단계는 홈 HTML 의 두 곳(챌린지 배지 🔥·캘린더 링크 📅 를 CSS 아이콘으로)과 자산 주소 네 개(v22985)·판 이름만 바꾼다.
// 해시 입력에서 그 셋을 V22.9.84 값으로 되돌려 돌리면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고, 그 뒤 --print-golden 으로 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)를 다시 얻었다.
// V22.9.86(2026-10-28): 디자인 보강 3단계는 홈 HTML 의 입력 바(T-14)·미리보기 줄 data-income·기록 없는 달의 빈 상태(T-18)·저장 알림 표식과 버튼(T-15)·홈 리포트 카드 ‘%’ 뒤 단어 잇개(V85:R-15)·빈 달 금액의 부호(V86:V-5), 자산 주소 다섯 개(v22986)·판 이름만 바꾼다.
// 해시 입력에서 그것들을 V22.9.85 모양으로 되돌려 돌리면 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고, 그 뒤 --print-golden 으로 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)를 다시 얻었다.
// V22.9.86 T-12(2026-10-29, 단독 커밋): 홈 예산 카드의 세 자리(게이지 --ab-today·하루 계획 줄·SMART NOTICE 띠)만 바뀐다. 해시하는 화면 원문 96개를
// T-12 전후로 떠서 그 세 자리를 지우면 모두 같음을 확인한 뒤(review-artifacts/design-uplift-2026-10-28/v86/t12-refund-compare.txt, 바뀐 17개·그 밖 차이 0)
// --print-golden 으로 다시 얻었고, 바뀐 값은 home·homeTrend·homePrev 셋이다.
// V22.9.87(2026-10-29): 디자인 보강 4단계는 꺼짐 화면에서 지난달 예산 카드 머리(V86:V-8)·자산 주소 세 개(v22987)·판 이름만 바꾼다. T-19·R-9 는 CSS·JS 이고, T-16 실행 취소 단추는 저장 직후 알림에만 있고, V-9 한 건 줄은 이 픽스처의 정기 항목이 알림 창 밖이라(‘다가오는 납부 없음’) 글자가 같다.
// 해시하는 화면 원문 96개를 V22.9.86(2766b5b)과 견주어 그 셋을 가리면 모두 같음을 확인한 뒤(review-artifacts/design-uplift-2026-10-28/v87/refund-compare.txt, 바뀐 54개·그 밖 차이 0) --print-golden 으로 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)를 다시 얻었다.
// 같은 판의 T-23(사용자 결정 D-1 = B, 2026-10-29)은 리포트 인라인 CSS 의 글꼴 목록에서 Pretendard 두 이름을 뺀다. 96개를 f0856b5 와 견주어 그 목록만 가리면 모두 같음을 확인한 뒤
// (review-artifacts/design-uplift-2026-10-28/v87/refund-compare-font.txt, 바뀐 10개·그 밖 차이 0) reports·reportsWeek 둘을 다시 얻었다.
// V22.9.88(2026-10-29): Codex 지적 6건은 꺼짐 화면을 바꾸지 않고 판 이름만 바뀐다. 판 이름을 V22.9.87 값으로 잠시 되돌린 같은 트리에서 옛 값 그대로
// 268개가 모두 통과함을 먼저 확인한 뒤 analysis·backupFull·backupMonth 세 값을 --print-golden 으로 다시 얻었다(V22.9.82 와 같은 방법).
// V22.9.88 Y-7(같은 판, 카카오 심사 의견): 카카오 답 글의 주소가 링크 버튼으로 옮겨 가 ‘kakao:이번달’(하루 한 번 붙는 ‘상세 분석 보기’ 주소가 있는 답)
// 하나가 바뀐다. Y-7 직전 번들(c3729c9)로 잠시 바꿔 돌리면 옛 값 그대로 268개가 모두 통과하고, Y-7 번들에서는 그 값 하나만(플래그 셋 모두) 달랐다.
// 그 뒤 --print-golden 으로 그 하나를 다시 얻었다. 나머지 카카오 값 넷은 그대로다.
// V22.9.89(2026-10-29, 디자인 작업 지시서 V2 6단계 + Codex Astra 리포트): 꺼짐 화면의 홈 세 개와 생활비 리포트 둘이 이번 판 티켓대로 바뀌고 판 이름이 바뀐다.
// 해시하는 화면 원문 96개를 V22.9.88(fe86b4e)과 견주어 판 이름만 가리면 다른 파일 27개의 조각이 모두 아래 티켓이고 그 밖 차이는 0이었다
// (review-artifacts/v89-numbers-trust-2026-10-29/refund-compare.txt): 홈 아랫줄 이름(U-02, 예산 없으면 ‘예산 없음·예산 안 정한 지출’), 오늘 쓴 돈 색(U-01),
// 카드 머리 ‘최근 7일’·‘마지막 7일’(U-11), 정기 카드 세 줄(U-07), 리포트 ‘오늘까지 N일 동안’·‘N일 평균’(Astra 2), ‘지출 N · 수입 N’(U-10), 등록 안 된 카드(U-09),
// 공유 글 ‘M/D(요일) 작성’(Astra 5). 그 뒤 --print-golden 으로 home·homeTrend·homePrev·reports·reportsWeek 와 판 이름만 바뀐 analysis·backupFull·backupMonth 를 다시 얻었다.
// V22.9.90(2026-10-30, 사용자 직접 확인 피드백): 홈 셸·홈 스크립트·V5 번들의 1년 캐시 주소가 v22986·v22987 → v22990 으로 바뀌고 판 이름이 바뀐다.
// 해시하는 화면 원문 96개를 V22.9.89(77d9b67)와 견주어 판 이름만 가리면 다른 파일 48개의 조각이 모두 그 주소(홈 셋은 셸·V5 두 주소, 나머지는 V5 주소)였고
// 그 밖 차이는 0이었다(판 이름만 다름 6 · 같음 42, review-artifacts/v90-user-feedback-2026-10-30/refund-compare.txt).
// 그 뒤 --print-golden 으로 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)를 다시 얻었다.
// V22.9.91(2026-10-30, 계정 잇기): 꺼짐 화면은 바뀌지 않고 판 이름만 바뀐다. 판 이름을 V22.9.90 값으로 잠시 되돌린 같은 트리에서 옛 값 그대로
// 268개가 모두 통과함을 먼저 확인한 뒤 analysis·backupFull·backupMonth 세 값을 --print-golden 으로 다시 얻었다(V22.9.88 과 같은 방법).
// V22.9.92(2026-10-30, 애드핏 준비·기능 둘러보기): 꺼짐 화면은 바뀌지 않고 판 이름만 바뀐다. 같은 방법(판 이름을 V22.9.91 값으로 잠시 되돌린
// 트리에서 옛 값 268개 통과 확인)으로 analysis·backupFull·backupMonth 세 값을 다시 얻었다.
// V22.9.93 Aside 2차 검수 뒤: 셸 CSS 주소(v22987 → v22993), 리포트 축 CSS(Q-19), 백업 카드사 글자 CSS(Q-18)만 더 바뀌었다. 차이 조각은 같은 폴더 work/ 에서 다시 확인했다.
// V22.9.93 Aside 전체 검수 뒤: 화면마다 사이드바 연간 링크(Q-6)·셸 주소, 홈은 지출자 칸 역할 이름(Q-9), 인라인 안내 스크립트는 제출 잠금(Q-4)만 더 바뀌었다. 차이 조각 전부 review-artifacts/v93-launch-fixes-2026-10-31/refund-compare.txt.
// V22.9.93(2026-10-31, 출시 전 수정): 꺼짐 화면의 홈 셋은 홈 셸 주소(v22990 → v22993)만, 분석·백업 둘은 판 이름만 바뀐다. 해시하는 화면 원문 96개를 V22.9.92(ca9c3b2)와
// 견주면 같음 68·다름 28 이고 다른 28개의 조각은 모두 그 두 가지였다(review-artifacts/v93-launch-fixes-2026-10-31/refund-compare.txt).
// 그 뒤 --print-golden 으로 home·homeTrend·homePrev·analysis·backupFull·backupMonth 여섯 값을 다시 얻었다.
// V22.9.94(통합 뒤): 바뀐 것은 판 이름뿐이다. 판 이름을 V22.9.93 으로 되돌려 돌리면 옛 값 그대로 268개가 모두 통과함을 먼저 확인한 뒤
// analysis·backupFull·backupMonth 세 값을 --print-golden 으로 다시 얻었다(V22.9.88 과 같은 방법). 그 밖의 값은 그대로다.
// V22.9.93 독립 검토 2차 뒤: 금액 읽기(Q-40·이중 쉼표)가 예산 미리보기 자산에 실려 주소가 v22979 → v22993 으로 바뀌었다. budgets 화면은 해시 입력에서 이 주소만 되돌리면 옛 값과 같음을 확인했다.
// V22.9.95(판 이름 꼬리표 LAUNCH-PREP, 안내 영역의 홈 셸 자산 주소 v22993 → v22995): 해시하는 화면 원문 96개를 V22.9.94(main 73d2f48)와 견주어 판 이름을 가리면
// 홈 셸 스크립트 주소 한 조각만 다름(같음 68·판 이름만 11·그 밖 17 모두 같은 조각, review-artifacts/v95-launch-prep-2026-11-02/work/compare-v94-v95.txt)을 확인한 뒤
// --print-golden 으로 다시 얻었다. 바뀐 값 6개(home·homeTrend·homePrev·analysis·backupFull·backupMonth), 그대로 19개(apiBatch 는 JSON 본문이라 값 자체가 같다).
// V22.9.96(판 이름 꼬리표 POLICY-EFFECTIVE, 방침 시행일 상수와 12절 문장만 바뀜): 해시 입력에서 판 이름을 V22.9.95-LAUNCH-PREP 로 되돌려 돌리면 옛 값 그대로 268개가 모두 통과함을
// 먼저 확인한 뒤(V22.9.82 와 같은 방법), analysis·backupFull·backupMonth 세 값을 --print-golden 으로 다시 얻었다. 그대로 22개.
// V22.9.97(판 이름 꼬리표 MONETIZATION-PREP, 후원 진입점이 홈·사이드바에 들어감): 해시하는 화면 원문 96개를 V22.9.96(af15e5a)과 견주어 판 이름을 가리면
// 후원 조각 3종(사이드바 abNavSupport 링크·홈 abHomeSupport 줄·홈 datalist 의 빈 option 끝 태그 생략)만 다름(같음 42·판 이름만 6·그 밖 48 모두 그 조각, review-artifacts/v97-monetization-prep-2026-11-02/work/compare-v96-v97.txt)을
// 확인한 뒤 --print-golden 으로 다시 얻었다. 바뀐 값 12개(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate), 그대로 13개(apiBatch 는 JSON 본문이라 값 자체가 같다).
// 옛 코드에서 무엇이 깨지는지 보려면 V22980_SOFT=1 로 돌린다(실패를 모두 적고 끝낸다).
// V22.9.103(2026-11-05): 방침 8절 리전 문구(시드니 → 서울)와 판 이름만 바뀐다. 판 이름을 V22.9.102 값으로 잠시 되돌린 같은 번들에서 옛 값 그대로 268개가
// 모두 통과함을 먼저 확인한 뒤 --print-golden 으로 다시 얻었고, 바뀐 값은 analysis·backupFull·backupMonth 셋(판 이름이 들어가는 화면·백업)이다.
// V22.9.104(2026-11-06): 카카오톡 인앱 시작 화면·동의 팝업·첫 가계부·수정 경쟁·공지 띠 ×·글 고침을 넣은 같은 번들에서 판 이름만 V22.9.103 으로 두면 옛 값
// 그대로 268개가 모두 통과함을 먼저 확인한 뒤 판 이름을 올려 다시 얻었다. 바뀐 값은 같은 셋(analysis·backupFull·backupMonth)뿐이다.
// V22.9.105(2026-11-06): 단톡방 링크 바로 열기(auth/kakao-room-open.js)를 넣은 같은 번들에서 판 이름만 V22.9.104 로 두면 옛 값 그대로 268개가
// 모두 통과함을 먼저 확인한 뒤 판 이름을 올려 다시 얻었다. 바뀐 값은 같은 셋(analysis·backupFull·backupMonth)뿐이다.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { BASE, app, ctx, fixture, intercept, page, post, skill, withClock } from "./lib-audit-v22934.mjs";

const PRINT_GOLDEN = process.argv.includes("--print-golden");
const SOFT = process.env.V22980_SOFT === "1";
// V22.9.99: 96 raw hash inputs compared with V98. Only version and authorized copy/title changes remain.
// Evidence: review-artifacts/v99-support-wording-2026-11-04/refund-normalized-comparison.json.
// V22.9.124(UI/UX 기준 점검, 2026-11-15): 셸 CSS 주소가 v22993 → v229124 로 바뀌어 셸을 부르는 화면 열두 곳(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·
// analysis·backupPage·backupFull·backupMonth·candidate)의 HTML 이 달라졌다. 그 가운데 analysis·backupFull·backupMonth 는 APP_VERSION 값도 들어가고, budgetAlerts 는 분류별 표의
// 쌓기 표식(.abStackTable·data-label)도 달라졌다. 셸 CSS 주소·APP_VERSION 값·표 표식만 옛 모양으로 되돌린 번들로 옛 값 그대로 268개가 모두 통과함을 먼저 확인했고
// (review-artifacts/v124-prelaunch-polish-2026-11-15/work/refund-reverse-check.txt), 그 뒤 --print-golden 으로 열두 값을 다시 얻었다. 나머지 13개(카카오 답·알림·옛 오류 화면 등)는 그대로다.
// V22.9.125(글자·굵기 눈금, 위계, 밀도, 2026-11-16): 스타일시트 셋의 주소(셸 v229124 → v229125, 홈 v22985 → v229125, 공통 v22919 → v229125)와 화면 인라인 CSS 의 글자 크기·굵기 값,
// 판 이름이 바뀌어 웹 화면 13곳(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate·legacyErr)의 HTML 이 달라졌다.
// 해시에 들어가는 원문 97개를 옛 번들(main f05d0f8)과 견주어 <style> 블록·스타일시트 주소·판 이름·인라인 굵기 둘을 가리면 모두 같음을 먼저 확인했고
// (review-artifacts/v125-hierarchy-density-2026-11-15/work/refund-hash-compare.txt: 같음 40 · 스타일·주소·판 이름만 다름 57 · 그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 카카오 답·알림 등 나머지 값은 그대로다. 정산 본문(v22979)은 원문 28개가 모두 같아 그대로다.
// V22.9.126(출시 전 최종 점검의 결함 수정, 2026-11-16): 판 이름이 바뀌었고, 백업 파일에서 초대코드·카카오 사용자 키를 뺐고(F-27), 복구 후보 화면의 가계부 선택지와 계획의 가계부(F-26),
// 알림 응답의 spender_check_count·total 두 칸(F-21)이 더해져 5곳(notifications·analysis·backupFull·backupMonth·candidate)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 운영 번들(main 9c3fa81)과 견줘 판 이름과 위 세 가지 말고는 같음을 먼저 확인했고
// (저장소 밖 검증 기록의 refund-hash-compare.txt), 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.127(수입·지출 고르기 단추, 2026-11-17): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.128(운영 웹 확인 수정, 2026-11-17): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.129(단톡방 웹 가계부 열기의 PC 길, 2026-11-18): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.130(방 전용 보기, 2026-11-18): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.131(기록 지키기, 2026-11-19): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.132(여는 중 화면, 2026-11-20): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.133(지운 방에서 한 번 눌러 새로 시작, 2026-11-20): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.134(단톡방 답 다듬기, 2026-11-20): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.135(함께 고치는 가계부, 2026-11-21): 판 이름만 바뀌어 3곳(analysis·backupFull·backupMonth)의 값이 달라졌다.
// 해시에 들어가는 원문 97개를 판 올리기 전 커밋과 견줘 판 이름 말고는 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.136(간격·색 정리, 2026-11-21): 스타일 블록의 간격·색 값과 스타일시트 주소(v229125 → v229136)가 바뀌어 11곳(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·candidate·legacyErr)의 값이,
// 판 이름이 바뀌어 2곳(backupFull·backupMonth)의 값이 달라졌다(analysis 는 둘 다). 해시에 들어가는 원문 97개를 바탕 커밋과 견줘 의도한 차이(스타일 블록·주소 셋·판 이름·인라인 스타일 둘)
// 말고는 같음을 먼저 확인했고(같음 40·의도한 차이만 57·그 밖의 차이 0), 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// V22.9.137(홈 단순화, 2026-11-21): 홈의 짜임(U-12 날짜 머리·한 줄 행, U-13 ‘이번 달 요약’ 카드·리포트 카드 기본 꺼짐·게이지와 들어온 돈·나간 돈 줄 없앰, U-14 끝난 지 사흘 지난 챌린지 숨김)과
// 홈 스타일시트 주소(v229136 → v229137)가 바뀌어 3곳(home·homeTrend·homePrev)의 값이 달라졌다. 해시에 들어가는 원문 97개를 바탕 커밋과 견줘
// 다른 원문은 홈 화면뿐이고 글자 차이는 위 변경뿐임을 먼저 확인했고(같음 80·홈 화면만 다름 17·그 밖의 차이 0), 그 뒤 --print-golden 으로 그 값들을 다시 얻었다. 나머지 값은 그대로다.
// 판 이름(V22.9.136 → V22.9.137)이 바뀌어 3곳(analysis·backupFull·backupMonth)의 값도 달라졌다. 판 올리기 앞뒤의 원문 97개를 견줘 뒤 원문의 판 이름을 옛 이름으로 되돌리면
// 바이트까지 같음을 먼저 확인했고(같음 86·판 이름만 다름 11·그 밖의 차이 0), 그 뒤 --print-golden 으로 그 값들을 다시 얻었다.
// V22.9.138(빠른 입력 시트 3층, 2026-11-21): 1년 캐시 자산 주소 셋(홈 스타일시트 mobile-home-v229137.css → v229138, 홈 스크립트 mobile-home-shell-v22995.js → v229138, V5 번들 accountbook-v5-v22993.js → v229138)과
// 판 이름이 바뀌어 12곳(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage·backupFull·backupMonth·candidate)의 값이 달라졌다. 해시에 들어가는 원문 97개를 바탕 커밋과 견줘 세 주소와 판 이름을 가리면 모두 같음을
// 먼저 확인했고(같음 43·주소·판 이름만 다름 54·그 밖의 차이 0), 그 뒤 --print-golden 으로 그 값만 다시 얻었다. 나머지는 그대로다.
// V22.9.139(애드센스 재심사 최종 보강, 2026-11-22): 공개 화면·전체 메뉴·정산·정기·결제수단·로그인 하단만 바뀌고 지문 화면에는 판 이름만 바뀌었다. 판 이름을 올리기 전의 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인한 뒤,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.140(공개 화면 판, 2026-11-22): 공개 글·첫 화면·전체 메뉴·결제수단 화면의 글만 바뀌고 지문 화면에는 판 이름만 바뀌었다. 판 이름을 올리기 전의 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인한 뒤,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.141(카카오 판, 2026-11-23): 카카오 답·안전망과 관리자 파일 대상 고르기만 바뀌고 지문 화면에는 판 이름만 바뀌었다. 판 이름을 올리기 전의 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인한 뒤,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.142(애드센스 1주차, 2026-11-24): 공개 글 합치기·방문 측정 CSP·/about 만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 판 이름을 올리기 전의 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인한 뒤,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.143(업데이트 소식, 2026-11-24): 업데이트 소식·RSS·공개 화면 문서 제목만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름만 V22.9.142 로 돌린 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인했다.
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.144(예산 명령의 해 말, 2026-11-24): 카카오 예산 명령의 달 읽기와 달력 답 순서만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.143 인 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인했다.
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.145(카카오톡 문장 사전, 2026-11-25): 공개 쪽 하나(/kakao-sentences)와 링크만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.144 인 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인했다.
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.146(실제 화면 사진·처리방침 알림, 2026-11-25): 공개 쪽(사진·문장·처리방침 알림)과 로그인 화면 옆 예시 카드의 낱말만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.145 인 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인했다.
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.147(모임 정산 계산기, 2026-11-26): 공개 쪽(모임 정산 계산기 /group-settlement 와 그 링크)만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.146 인 번들에서 옛 지문 268개가 모두 통과함을 먼저 확인했다.
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.148(첫 기록, 2026-11-27): 카카오 답의 관제 분류·못 알아들은 뒤 바로답·1:1 도움말 예시와 웹 정산 소수 몫(V147:G-2)만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.147 인 번들에서 옛 지문이 모두 통과했고,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.149(정기 수입·지출 화면, 2026-11-30): 정기 수입·지출 화면(/reserve-plans)과 설정 화면의 정기 항목 칸만 바뀌고 지문 화면(로그인 가계부)에는 판 이름만 바뀌었다. 이 판 코드에 판 이름 V22.9.148 인 번들에서 옛 지문이 모두 통과했고,
// --print-golden 으로 판 이름이 들어가는 analysis·backupFull·backupMonth 세 값만 다시 얻었다. 나머지 22개는 그대로다.
// V22.9.150(홈 개편 — 흐름이 보이는 장부, 2026-12-01): 홈 화면(/app)을 새로 짜 home·homeTrend·homePrev 세 값이 바뀌었다(옛 값은 V22.9.149 까지의 홈 — 화면 전체가 다르다). 세 플래그 값(없음·"0"·"false")의
// 홈이 서로 같다는 뜻은 그대로다(아래 대조가 세 값을 모두 이 지문과 견준다). 판 이름이 들어가는 analysis·backupFull·backupMonth 도 다시 얻었다.
// --print-golden 으로 바뀐 것은 home·homeTrend·homePrev·analysis·backupFull·backupMonth 뿐이고 나머지 19개는 그대로다.
// V22.9.151(계획·리포트 개편, 2026-12-02): 예산(/budgets)·생활비 리포트(/reports 월간·주간) 화면을 새로 짜 budgets·reports·reportsWeek 가 바뀌었다 — 세 플래그 값(없음·"0"·"false")이 서로 같다는 뜻은 그대로다(아래 대조가 세 값을 모두 이 지문과 견준다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 도 달라졌다. --print-golden 으로 그 6개 값을 다시 얻었고 나머지 19개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.152(단톡방 이름 번호·카카오 본인 확인, 2026-12-03): 화면 HTML 은 그대로다(이름 번호 규칙이 바뀌었지만 이 픽스처의 이름표는 겹치지 않아 같은 이름을 그린다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다. --print-golden 으로 그 3개 값을 다시 얻었고 나머지 22개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.153(카카오 기록 해석·백업, 2026-12-03): 화면 HTML 은 그대로다(카카오 해석·백업 읽기·가져오기 판정만 바뀌었다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다. --print-golden 으로 그 3개 값을 다시 얻었고 나머지 22개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.154(관리 화면·카카오톡 본인 확인, 2026-12-03): 관리자 화면 둘 — candidate(백업 복구 후보)·legacyErr(옛 관리자 대시보드 /?legacy=1) — 이 관리 틀(왼쪽 관리 메뉴·맨 위 찾기 칸,
// 사용자 앱 메뉴·아래 탭 없음)로 바뀌었고, 판 이름이 들어가는 analysis·backupFull·backupMonth 가 달라졌다. --print-golden 으로 그 5개 값을 다시 얻었고 나머지 20개(사용자 화면·카카오 답·백업 파일·리다이렉트)는 바탕 커밋의 지문 그대로다.
// V22.9.154 Codex 처음 검토 고침: 관리 틀의 맨 위 찾기 칸이 GET → POST 로 바뀌었다(붙여 넣은 주소의 채팅 키가 주소창·기록에 남지 않게). 두 관리자 화면 원문을
// 고치기 전 커밋(489b7200)과 견주면 차이는 그 form 의 method 한 곳뿐이다 — --print-golden 으로 candidate·legacyErr 두 값을 다시 얻었고 나머지 23개는 그대로다.
// V22.9.155(관리 화면·카카오톡 본인 확인, 2026-12-04): 사용자 화면 HTML 은 그대로다(관리 화면이 관리 틀로 바뀌고 본인 확인 안내가 더해졌다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 와 관리 화면 legacyErr 만 달라졌다. --print-golden 으로 그 4개 값을 다시 얻었고 나머지 21개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.156(관리 화면 가계부 범위, 2026-12-04): 사용자 화면 HTML 은 그대로다(가계부를 고른 옛 관리 화면(legacyErr)의 머리 작은 글이 ‘관리 · <가계부 이름>’ 이 됐다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 와 관리 화면 legacyErr 만 달라졌다. --print-golden 으로 그 4개 값을 다시 얻었고 나머지 21개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.157(총무 정산, 2026-12-04): 사용자 화면 HTML 은 그대로다(총무 정산 카드·화면은 스위치를 켠 가계부에만 — 이 검사의 화면은 모두 꺼진 가계부다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다. --print-golden 으로 그 3개 값을 다시 얻었고 나머지 22개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.158(총무 정산 완료, 2026-12-05): 사용자 화면 HTML 은 그대로다(총무 정산의 완료·이력 칸은 스위치를 켠 가계부의 총무 화면에만, 지금 정산 이력 표의 총무 줄은 총무 항목이 있을 때만 — 이 검사의 화면은 모두 꺼진 가계부이고 총무 항목이 없다).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다. --print-golden 으로 그 3개 값을 다시 얻었고 나머지 22개는 그대로다(바탕 커밋의 지문과 견줬다).
// V22.9.159(카카오·서버 화면 고침, 2026-12-05): 홈 ‘분류·키워드’ 바로가기가 보던 달을 싣고(home·homeTrend·homePrev) 예산 머리 카드의 셋째 칸 이름이 ‘계획 차액(예상 수입 − 지출 예산)’ 으로 바뀌어(budgets) 그 넷이 달라졌다(의도).
// 판 이름이 들어가는 analysis·backupFull·backupMonth 도 달라졌다. 플래그 없음 장면의 해시 입력 19개를 바탕 커밋과 견줘 이 셋(바로가기의 달·칸 이름·판 이름)을 되돌리면
// 바이트까지 같음을 먼저 확인했고(같음 12·의도한 차이만 7·그 밖의 차이 0), 그 뒤 --print-golden 으로 그 7개 값을 다시 얻었다. 나머지 18개는 그대로다.
// V22.9.160(웹 화면 스크립트 고침, 2026-12-05): 사용자 화면 HTML 의 바뀜은 1년 캐시 자산 주소(…-v229160.js·report-v229160.css·accountbook-budget-preview-v229160.js)와
// 예산 편집기 저장 띠의 칸 이름(V159:F-37 ‘계획 차액(예상 수입 − 지출 예산)’)뿐이다. 판 이름은 그대로(판 의식 몫). 플래그 없음 장면의 해시 입력 19개를 바탕 커밋(88157236)과
// 견줘 그 둘을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 10·의도한 차이만 9·그 밖의 차이 0 — 판 폴더 work/refund-diff.mjs), 그 뒤 --print-golden 으로
// 그 9개 값(home·homeTrend·homePrev·budgets·budgetAlerts·reports·reportsWeek·analysis·backupPage)을 다시 얻었다. analysis 는 자산 주소 때문이다. 나머지 16개는 그대로다.
// V22.9.160 판 의식(판 이름, 2026-12-05): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 판 의식 전 머리(0e46980a)와 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0), 그 뒤 --print-golden 으로
// 그 3개 값을 다시 얻었다. 나머지 22개는 판 의식 전 그대로다.
// V22.9.161(금액 낱말이 든 제목의 홈 줄 표시 고침, 2026-12-06): 구현(두 벌 제목 bdi·제목 가리기 style 의 안전장치)은 이 검사의 화면 지문을 바꾸지 않았다(바탕 커밋과 지문 표가 같다).
// V22.9.161 판 의식(판 이름, 2026-12-06): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 판 의식 전 머리(7cb87039)와 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0), 그 뒤 --print-golden 으로
// 그 3개 값을 다시 얻었다. 나머지 22개는 판 의식 전 그대로다.
// V22.9.162(카카오 판 — 저장 답 분류 한 줄·분류 물음·분류 단추와 키워드 기억·음식 낱말·1:1 좁은 자동 선택, 2026-12-07): 구현은 이 검사의 화면 가운데 홈 셋(home·homeTrend·homePrev)만
// 바꿨다 — 분류 규칙을 싣는 홈 셸의 1년 캐시 주소가 이 판 번호로 올라 홈 화면 HTML 의 그 주소가 달라졌다(의도, 지문 표는 판 의식에서 고정).
// V22.9.162 판 의식(판 이름, 2026-12-07): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 도 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(f637fd55)과 견줘 판 이름과 이 판이 올린 자산 주소 둘(홈 셸·분류 규칙)을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 13·의도한 차이만 6·그 밖의 차이 0),
// 그 뒤 --print-golden 으로 그 6개 값을 다시 얻었다. 나머지 19개는 바탕 그대로다.
// V22.9.163(단톡방 둘째 사람 기록 길·후원 안내 화면의 소통방 링크, 2026-12-07): 구현은 이 검사의 화면 지문을 바꾸지 않았다(바탕 커밋과 지문 표가 같다).
// V22.9.163 판 의식(판 이름, 2026-12-07): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(576eafd3)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0), 그 뒤 --print-golden 으로
// 그 3개 값을 다시 얻었다. 나머지 22개는 바탕 그대로다.
// V22.9.164(외부 검토 결함 고침 — 카카오 기록 해석·서버·웹, 2026-12-08): 구현은 이 검사의 화면 지문을 바꾸지 않았다(바탕 커밋과 지문 표가 같다).
// V22.9.164 판 의식(판 이름, 2026-12-08): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(8f277f53)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0), 그 뒤 --print-golden 으로
// 그 3개 값을 다시 얻었다. 나머지 22개는 바탕 그대로다.
// V22.9.166 W 갈래(수입 명사로 끝나는 기록·분류 낱말, 2026-12-09): 구현은 이 검사의 화면 가운데 홈 셋(home·homeTrend·homePrev)만 바꿨다 — 분류 규칙·홈 셸·홈 스크립트의
// 1년 캐시 주소가 v229166 으로 올라 홈 화면 HTML 의 그 주소들이 달라졌다(의도). 바탕(f62a20ba)과 이 검사의 해시 입력 97개를 견줘 세 주소를 가리면 바이트까지 같음을 먼저
// 확인했고(같음 80·주소만 다름 17·그 밖의 차이 0), 그 3개 값을 이 갈래 번들 값으로 옮겼다. 나머지 22개는 바탕 그대로다(판 이름은 판 의식에서).
// V22.9.165 W 갈래(분류 낱말·웹 빠른 입력과 검색, 2026-12-08): 구현은 이 검사의 화면 가운데 홈 셋(home·homeTrend·homePrev)만 바꿨다 — 홈 셸(분류 규칙을 싣는다)과
// 홈 스크립트의 1년 캐시 주소가 v229165 로 올라 홈 화면 HTML 의 그 두 주소가 달라졌다(의도). 바탕(a5a77766)과 이 검사의 플래그 없음 장면 화면 14개를 견줘 두 주소를
// 되돌리면 바이트까지 같음을 먼저 확인했고(같음 11·주소만 다름 3·그 밖의 차이 0), 그 3개 값을 이 갈래 번들 값으로 옮겼다. 나머지 22개는 바탕 그대로다(판 이름은 판 의식에서).
// V22.9.165 판 의식(판 이름, 2026-12-09): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(695a76a0)과 견줘 판 이름과 W 갈래가 올린 홈 셸 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 13·의도한 차이만 6 — 홈 셋은 W 갈래 값 그대로·
// 그 밖의 차이 0), 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(c3e59586) 그대로다.
// V22.9.166 판 의식(판 이름, 2026-12-11): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(eb14b90e)과 견줘 판 이름과 W 갈래가 올린 홈 셸 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 13·의도한 차이만 6 — 홈 셋은 W 갈래 값 그대로·
// 그 밖의 차이 0), 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(070183b3) 그대로다.
// V22.9.167 W 갈래(‘취소’ 끝말·‘환불’ 부정과 대기·분류 낱말·모델 이름 뒤 금액, 2026-12-11): 구현은 이 검사의 화면 가운데 홈 셋(home·homeTrend·homePrev)과 예산(budgets)만 바꿨다 — 분류 규칙·
// 홈 셸·홈 스크립트의 1년 캐시 주소가 v229167 로, 예산 저장 띠 스크립트(공용 금액 판정을 싣는다)의 주소가 v229160 → v229167 로 올라 그 화면 HTML 의 주소들이 달라졌다(의도).
// 바탕(0febd3f0)과 이 검사의 해시 입력 97개를 견줘 네 주소를 가리면 바이트까지 같음을 먼저 확인했고(같음 75·주소만 다름 22·그 밖의 차이 0), 그 4개 값을 이 갈래 번들 값으로 옮겼다.
// 나머지 21개는 바탕 그대로다(판 이름은 판 의식에서).
// V22.9.167 판 의식(판 이름, 2026-12-12): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(0febd3f0)과 견줘 판 이름과 W 갈래가 올린 홈 셸·예산 미리 보기 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 12·의도한 차이만 7 — 홈 셋·예산은 W 갈래 값 그대로·
// 그 밖의 차이 0), 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(70b33f4e) 그대로다.
// V22.9.168 입력 갈래(‘환불’ 의 진행·대기 꼴·긴 소수 금액 조각과 긴 숫자 줄의 판정 시간, 2026-12-12): 공용 입력 판정(transactionTypeFromText·moneyTokenSpans)을 싣는
// 홈 셸·홈 스크립트·예산 저장 띠 스크립트의 1년 캐시 주소가 v229167 → v229168 로 올라 홈 셋(home·homeTrend·homePrev)과 예산(budgets)의 HTML 주소만 달라졌다. 바탕(3134c5c1)과
// 이 검사의 해시 입력 97개를 견줘 세 주소를 가리면 바이트까지 같음을 먼저 확인했고(같음 75·세 주소만 다름 22·그 밖의 차이 0), 그 4개 값만 이 갈래 번들 값으로 옮겼다. 나머지는 그대로다.
// V22.9.168 판 의식(판 이름, 2026-12-13): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(3134c5c1)과 견줘 판 이름과 입력 갈래가 올린 홈 셸·예산 저장 띠 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 12·의도한 차이만 7 — 홈 셋·예산은 입력 갈래 값 그대로·
// 그 밖의 차이 0), 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(e4c9bd55) 그대로다.
// V22.9.169 W-1(휴대폰 홈 ‘입력 바로 기록’ 바로가기, 2026-12-13): 쓸 수 있는 세션의 그 바로가기에 빠른 입력을 여는 표시(data-ab-quick-open)를 달아 홈 셋(home·homeTrend·homePrev)의
// HTML 만 달라졌다. 바탕(64ec5a70)과 이 검사의 해시 입력 97개를 견줘 그 표시를 가리면 바이트까지 같음을 먼저 확인했고(같음 80·표시만 다름 17·그 밖의 차이 0 — 판 폴더
// work/hash-dump-compare-v169.mjs), 그 뒤 --print-golden 으로 홈 셋의 값을 다시 얻었다. 나머지는 그대로다.
// V22.9.169 판 의식(판 이름, 2026-12-14): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(d4c27508)과 견줘 판 이름과 W-1 이 홈 바로가기에 붙인 표시를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 13·의도한 차이만 6 — 홈 셋은 구현 값 그대로·
// 그 밖의 차이 0), 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(6be5f420) 그대로다.
// V22.9.171 판 의식(판 이름, 2026-12-16): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(1c57e73d)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(5af0776e) 그대로다(= 바탕).
// V22.9.173 판 의식(판 이름, 2026-12-17): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(d2ffa4da)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(f88d88b4) 그대로다(= 바탕).
// V22.9.174 판 의식(판 이름, 2026-12-17): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(51f4343e)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(e6dab05d) 그대로다(= 바탕).
// V22.9.175 판 의식(판 이름, 2026-12-17): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(82c8eb39)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(ac418e18) 그대로다(= 바탕).
// V22.9.176 판 의식(판 이름, 2026-12-18): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(af36fc8b)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(29a43ebd) 그대로다(= 바탕).
// V22.9.177 판 의식(판 이름, 2026-12-18): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(1aa3afc0)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(e047a162) 그대로다(= 바탕).
// V22.9.178 판 의식(판 이름, 2026-12-19): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 19개를
// 바탕(82ddab4f)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(27becda8) 그대로다(= 바탕).
// V22.9.179 구현(답 줄이기, 2026-12-21): 카톡 삭제·복구 답의 기록 줄이 ‘01번 - 저녁 / 12,000원 / 현금 / 식비’ 에서 ‘01번 저녁 · 12,000원 · 현금 · 식비’ 로 바뀌어
// kakaoDelete·kakaoRestore 만 달라졌다(의도 — 글의 다른 바이트는 같다, 판 폴더 refund-check 의 대조). 환불 연결 쪽 지문(kakaoUndoItem 등)은 그대로다.
// V22.9.179 판 의식(판 이름, 2026-12-20): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(3527854a)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 16·의도한 차이만 5·그 밖의 차이 0 — 구현이 바꾼 열쇠 kakaoDelete·kakaoRestore 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(e4d9ed25) 그대로다.
// V22.9.180 판 의식(판 이름, 2026-12-21): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(5cebd427)과 견줘 판 이름을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 18·의도한 차이만 3·그 밖의 차이 0 — 이 판의 구현은 지문을 고치지 않았다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(7ec8bac8) 그대로다(= 바탕).
// V22.9.181 구현(잘못 저장 막기, 2026-12-22): 홈 화면이 싣는 빠른 입력 스크립트의 주소가 /assets/mobile-home-shell-v229168.js 에서 -v229181.js 로 바뀌어 홈 셋(home·homeTrend·homePrev)만
// 달라졌다(의도). 이 검사의 해시 입력 21개를 바탕(f05901e5)과 견줘 그 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 18·의도한 차이만 3·그 밖의 차이 0), 그 세 값만 옮겼다.
// V22.9.181 판 의식(판 이름, 2026-12-22): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(f05901e5)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 15·의도한 차이만 6·그 밖의 차이 0 — 구현이 바꾼 열쇠 home·homeTrend·homePrev 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(b855ffe3) 그대로다.
// V22.9.182 구현(앞 달 예산 복사, 2026-12-22): 이번 달 예산 화면의 분류별 한도 끝에 다음 달 예산 화면으로 가는 링크(‘11월 예산도 미리 정하기’)가 생겨 budgets 만 달라졌다(의도).
// 이 검사의 해시 입력 21개를 바탕(41d282ba)과 견줘 그 링크를 빼면 바이트까지 같음을 먼저 확인했고(같음 20·의도한 차이만 1·그 밖의 차이 0), 그 값만 옮겼다.
// V22.9.182 판 의식(판 이름, 2026-12-23): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(41d282ba)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 17·의도한 차이만 4·그 밖의 차이 0 — 구현이 바꾼 열쇠 budgets 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(7577fab5) 그대로다.
// V22.9.183 구현(매달 같은 예산, 2026-12-23): 예산 화면의 분류별 한도 아래에 ‘매달 같은 예산’ 카드가 생겨 budgets 만 달라졌다(의도).
// 이 검사의 해시 입력 21개를 바탕(7b0ab6fd)과 견줘 그 카드를 빼면 바이트까지 같음을 먼저 확인했고(같음 20·의도한 차이만 1·그 밖의 차이 0), 그 값만 옮겼다.
// V22.9.183 판 의식(판 이름, 2026-12-23): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(7b0ab6fd)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 17·의도한 차이만 4·그 밖의 차이 0 — 구현이 바꾼 열쇠 budgets 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(af9d7ab4) 그대로다.
// V22.9.184 구현(소비 분석 월급날 기준 보기, 2026-12-24): 소비 분석 위에 [1일 기준 | 월급날 기준] 전환 줄과 그 CSS 링크가 생기고, 요약 원 아래의 고정 줄 색(#edf0f4)이 화면 변수로 바뀌어 analysis 만 달라졌다(의도).
// 이 검사의 해시 입력 21개를 바탕(e8f439dd)과 견줘 그 셋을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 20·의도한 차이만 1·그 밖의 차이 0), 그 값만 옮겼다.
// V22.9.184 판 의식(판 이름, 2026-12-24): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(e8f439dd)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 18·의도한 차이만 3·그 밖의 차이 0 — 구현이 바꾼 열쇠 analysis 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(20f73e3d) 그대로다.
// V22.9.185 구현(평소 말 그대로 적은 기록, 2026-12-24): 홈 셸 스크립트와 예산 저장 띠 스크립트의 1년 캐시 주소가 v229185 로 올라 홈 셋(home·homeTrend·homePrev)과 예산(budgets)의 HTML 주소만
// 달라졌다(의도). 이 검사의 해시 입력 21개를 바탕(efedeb03)과 견줘 그 두 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 17·의도한 차이만 4·그 밖의 차이 0), 그 네 값만 옮겼다.
// V22.9.185 판 의식(판 이름, 2026-12-24): 판 올리기로 판 이름이 바뀌어 그 이름이 들어가는 analysis·backupFull·backupMonth 만 달라졌다(의도). 플래그 없음 장면의 해시 입력 21개를
// 바탕(efedeb03)과 견줘 판 이름과 이 판이 일부러 바꾼 글을 되돌리면 바이트까지 같음을 먼저 확인했고(같음 14·의도한 차이만 7·그 밖의 차이 0 — 구현이 바꾼 열쇠 home·homeTrend·homePrev·budgets 는 구현 커밋에서 고정했다),
// 그 뒤 --print-golden 으로 판 이름 셋의 값을 다시 얻었다. 나머지 22개는 판 의식 전 머리(a3c08c5c) 그대로다.
// V22.9.186 구현(V22.9.185 가 잘못 바꾼 평소 말 되돌림, 2026-12-24): 홈 셸 스크립트의 1년 캐시 주소가 v229186 으로 올라 홈 셋(home·homeTrend·homePrev)의 HTML 주소만 달라졌다(의도).
// 이 검사의 해시 입력 21개를 바탕(0b8c3936)과 견줘 그 주소를 되돌리면 바이트까지 같음을 먼저 확인했고(같음 18·의도한 차이만 3·그 밖의 차이 0), 그 세 값만 옮겼다.
const FLAG_OFF_GOLDEN = {
  "home": "200 81d33c3a06e9af9126e4eef1",
  "homeTrend": "200 72ab6a80f59a0d4ef6771ff3",
  "homePrev": "200 42c6e22f93c84231f45ff00b",
  "budgets": "200 d68c6399495fb05640bc5f37",
  "budgetAlerts": "200 9b756009578994c00e311971",
  "notifications": "200 66c9272b3c7b49d47411251a",
  "reports": "200 65226b69fe4e3b729179fb0c",
  "reportsWeek": "200 aaecd9cfebe49d3151315ec1",
  "analysis": "200 239f2c7c61920ba90b19729e",
  "backupPage": "200 05ce21cb9456263cc60f7d2c",
  "kakao:이번달": "200 c3a7aa573104021452785c13",
  "kakao:합계": "200 0854d2cb7ed3d096e125ffcb",
  "kakao:남은예산": "200 58c746ce8d2af96e6b3f2920",
  "kakao:지난달 요약": "200 308d7377195a57406450c26d",
  "kakao:이번달 수입": "200 05709e1ead60d8181855b138",
  "backupFull": "200 48bed697d101b395218ade12",
  "backupMonth": "200 ebfb925f8764323c70253d97",
  "candidate": "200 48422e08636a4474d2369f95",
  "legacyErr": "200 6bf48206a5c0bb2bfdd06a26",
  "myUpdate": "303 /my?month=2026-10&household_id=house-home&msg=updated#records",
  "apiBatch": "200 {\"ok\":true,\"updatedCount\":1}",
  "adminBulk": "303 /?legacy=1&month=2026-10&household_id=house-home&tab=transactions&msg=bulk_updated",
  "kakaoDelete": "6d237a2d14c1f1617005c7e8",
  "kakaoUndoItem": "4b4cef4eedf1c84f21621d08",
  "kakaoRestore": "7f48e8d67ec21379032764d3"
};

const failures = [];
let checks = 0;
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 300); } catch (_) { return String(value).slice(0, 300); } };
function record(pass, message, detail = "") { checks += 1; if (!pass) failures.push(detail ? `${message} :: ${detail}` : message); }
const t = {
  ok: (value, message) => record(Boolean(value), message),
  eq: (actual, expected, message) => record(actual === expected, message, `실제 ${show(actual)} / 기대 ${show(expected)}`),
  deepEq: (actual, expected, message) => {
    let pass = true;
    try { assert.deepStrictEqual(actual, expected); } catch (_) { pass = false; }
    record(pass, message, `실제 ${show(actual)} / 기대 ${show(expected)}`);
  },
  has: (text, needle, message) => record(String(text ?? "").includes(needle), message, `‘${needle}’ 없음: ${show(String(text ?? "").slice(0, 200))}`),
  lacks: (text, needle, message) => record(!String(text ?? "").includes(needle), message, `‘${needle}’ 있음`),
};
async function load(rel) { try { return await import(new URL(rel, import.meta.url).href); } catch (_) { return {}; } }
const domain = await load("../src/modules/domain/refund-links.js");
const feature = await load("../src/modules/features/settlement-refund-links.js");
const budgetsMod = await load("../src/modules/domain/budgets.js");
const outlookMod = await load("../src/modules/domain/spending-outlook.js");
const challengeMod = await load("../src/modules/my/report-challenge.js");
const replyTexts = await load("../src/modules/kakao/reply-texts.js");
const editSession = await load("../src/modules/kakao/edit-session-v4.js");
const call = (mod, name, ...args) => { try { return typeof mod[name] === "function" ? mod[name](...args) : undefined; } catch (_) { return undefined; } };
const callAsync = async (mod, name, ...args) => { try { return typeof mod[name] === "function" ? await mod[name](...args) : undefined; } catch (error) { return { thrown: String(error?.message || error) }; } };
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const sha = (text) => createHash("sha256").update(String(text)).digest("hex").slice(0, 24);
const decode = (text = "") => String(text).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const textOf = (html = "") => decode(String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

// ── 자료 ────────────────────────────────────────────────────────────────────────
const HH = "house-home";
const MONTH = "2026-10";
const TODAY = "2026-10-15";
const KAKAO_BIN = "kakao_login:2265";
const uid = (prefix, n) => `${prefix}000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const E0 = uid("0e", 0); const E1 = uid("0e", 1); const E2 = uid("0e", 2); const E9 = uid("0e", 9); const K1 = uid("0e", 11);
const S1 = uid("05", 1); const R1 = uid("0f", 1); const R2 = uid("0f", 2); const R3 = uid("0f", 3); const R9 = uid("0f", 9);
const EOLD = uid("0e", 25); const ROLD = uid("0f", 25);
const tx = (id, user, type, amount, category, memo, date, extra = {}) => ({ id, household_id: HH, user_id: user, type, amount, category, memo, payment_method: "카드", transaction_date: date, source: "my_web", raw_text: memo, created_at: `${date}T09:00:00.000Z`, ...extra });
// 10월(시계 10-15): 지출 142,000원(생활 100,000·식비 42,000), 수입 2,060,000원(급여 2,000,000·환급 60,000).
// 연결: link-1 생활 100,000 ↔ 환급 40,000(10-12), link-2 9월 가전 80,000 ↔ 환급 20,000(10-14, 다른 달 원지출), link-9 9월 식비 ↔ 9월 환급 10,000.
const ROWS = () => [
  tx(E0, "user-bin", "expense", 80000, "가전", "가전 구매", "2026-09-20"),
  tx(E9, "user-bin", "expense", 50000, "식비", "장보기", "2026-09-08"),
  tx(R9, "user-bin", "income", 10000, "환급", "장보기 환불", "2026-09-10"),
  tx(E1, "user-bin", "expense", 100000, "생활", "쿠팡 주문", "2026-10-03"),
  tx(E2, "user-wifi", "expense", 30000, "식비", "점심", "2026-10-05"),
  tx(S1, "user-bin", "income", 2000000, "급여", "월급", "2026-10-10"),
  tx(R1, "user-bin", "income", 40000, "환급", "쿠팡 환불", "2026-10-12"),
  tx(R2, "user-wifi", "income", 20000, "환급", "가전 환불", "2026-10-14"),
  tx(K1, "user-bin", "expense", 12000, "식비", "저녁", TODAY, { source: "kakao_skill", source_user_key: KAKAO_BIN, payment_method: "현금", created_at: `${TODAY}T03:00:00.000Z` }),
];
const linkRow = (id, expense, refund, amount, at) => ({ id, household_id: HH, expense_id: expense, refund_id: refund, amount, created_by: "user-bin", created_at: at });
const LINKS = () => [linkRow("link-9", E9, R9, 10000, "2026-09-10T01:00:00Z"), linkRow("link-1", E1, R1, 40000, "2026-10-12T01:00:00Z"), linkRow("link-2", E0, R2, 20000, "2026-10-14T01:00:00Z")];
const OCT_BUDGET = () => ({ id: "budget-v22980-total", household_id: HH, month: MONTH, category: "__total", amount: 100000, created_at: "2026-10-01T00:00:00.000Z" });

function seed(fx, { flag, rows = ROWS(), links = [], budgets = [OCT_BUDGET()] } = {}) {
  if (flag === undefined) delete fx.env.REFUND_LINKS_ENABLED; else fx.env.REFUND_LINKS_ENABLED = flag;
  fx.env.ADMIN_SESSION_SECRET = "qa-admin-session-secret";
  fx.env.ADMIN_API_TOKEN = "qa-admin-api-token";
  fx.env.ADMIN_PASSWORD = "qa-admin-pass";
  fx.db.transactions = rows;
  fx.db.accountbook_refund_links = links;
  fx.db.accountbook_budgets = [...(fx.db.accountbook_budgets || []), ...budgets];
  fx.db.accountbook_settings.push({ id: "sel-v22980-refund", key: "kakao_selected_household_v2251:user-bin", value: HH, created_at: "2026-07-01T00:00:00Z" });
}

// ── 메모리 흉내: 내장 조회·트리거·일괄 수정 RPC·기록 삭제의 CASCADE ──────────────────────────────
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const rpcError = (message) => json({ code: "P0001", details: null, hint: null, message }, 400);
const absent = () => json({ code: "PGRST205", details: null, hint: null, message: "Could not find the table 'public.accountbook_refund_links' in the schema cache" }, 404);
const outage = () => json({ code: "QA", message: "synthetic outage" }, 503);
const minusDays = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
const findTx = (fx, id) => fx.db.transactions.find((row) => String(row.id) === String(id)) || null;
// SQL accountbook_refund_link_guard_v22979 와 같은 순서(행 단위, 문장 시작 때의 연결·상대 기록).
function guard(fx, row, patch) {
  const links = fx.db.accountbook_refund_links || [];
  const asExpense = links.filter((l) => l.expense_id === row.id);
  const asRefund = links.filter((l) => l.refund_id === row.id);
  const sum = (list) => list.reduce((total, l) => total + Number(l.amount), 0);
  if (!asExpense.length && !asRefund.length) return "";
  const next = { ...row, ...patch };
  if (String(next.household_id) !== String(row.household_id) || next.type !== row.type) return "refund_link_locked_kind";
  if (next.amount === null || next.amount === undefined || Number(next.amount) < Math.max(sum(asExpense), sum(asRefund))) return "refund_link_locked_amount";
  if (asRefund.length && (next.category ?? null) !== (row.category ?? null)) return "refund_link_locked_category";
  if (String(next.transaction_date) !== String(row.transaction_date)) {
    const day = String(next.transaction_date);
    if (asExpense.some((l) => { const r = findTx(fx, l.refund_id); return r && (day > r.transaction_date || day < minusDays(r.transaction_date, 365)); })) return "refund_link_locked_date";
    if (asRefund.some((l) => { const e = findTx(fx, l.expense_id); return e && (e.transaction_date > day || e.transaction_date < minusDays(day, 365)); })) return "refund_link_locked_date";
  }
  return "";
}
const pick = (row, cols) => (row ? Object.fromEntries(cols.map((col) => [col, row[col] ?? null])) : null);
// V22.9.151 적용분(변이 실행에서 찾음 — 적용분 Codex 처음 검토가 새 검사에서 짚은 것과 같은 틈): 예전에는 묶음 조회에 고정 칸(환급·지출 거래의 칸 목록)을 채워 돌려줘,
//   코드가 묶음의 칸을 줄여도(환급 거래를 !inner(id) 로 — 차감 판정이 읽는 refund.household_id 가 빠진다) 이 검사가 통과했다. 이제 운영 PostgREST 처럼 요청의 select 에 적힌
//   맨 위 칸과 묶음(별칭:표!관계(칸,…))의 칸만 돌려준다.
// V22.9.151 적용분 Codex 재검토(검사): 묶음마다 관계(표!외래키…)도 돌려준다(relations). 운영 PostgREST 는 관계가 DB 에 없으면 PGRST200(400)으로 거절하는데 예전 흉내는
//   관계 이름을 보지 않아, 코드의 외래키 이름이 틀려도(운영에서는 차감 조회·/ready 점검이 늘 실패) 통과했다. 외래키 이름은 이 표를 만드는 SQL 에서 읽는다.
function selectShape(select) {
  const top = [], embeds = {}, relations = {};
  let depth = 0, cur = "";
  const flush = () => {
    const part = cur.trim();
    cur = "";
    if (!part) return;
    const open = part.indexOf("(");
    if (open < 0) { top.push(part); return; }
    const colon = part.indexOf(":");
    const alias = part.slice(0, colon >= 0 && colon < open ? colon : open);
    embeds[alias] = part.slice(open + 1, part.lastIndexOf(")")).split(",").map((col) => col.trim()).filter(Boolean);
    relations[alias] = part.slice(colon >= 0 && colon < open ? colon + 1 : 0, open);
  };
  for (const ch of String(select || "")) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) flush(); else cur += ch;
  }
  flush();
  return { top, embeds, relations };
}
const REFUND_LINK_SQL = (() => { const path = new URL("../migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql", import.meta.url); return existsSync(path) ? readFileSync(path, "utf8") : ""; })();
const refundFkey = (column) => (REFUND_LINK_SQL.match(new RegExp(`CONSTRAINT\\s+(\\w+)\\s+FOREIGN KEY\\s*\\(${column}\\)\\s*REFERENCES\\s+public\\.transactions\\(id\\)`)) || [])[1] || "";
// 환급 쪽은 달 거르기(refund.transaction_date)가 연결 줄까지 거르도록 !inner, 지출 쪽은 그냥 붙인다 — 차감 읽기와 /ready 점검이 같은 select 를 쓴다.
const REFUND_EMBED_RELATIONS = Object.freeze({ refund: `transactions!${refundFkey("refund_id")}!inner`, expense: `transactions!${refundFkey("expense_id")}` });
const relationsMatch = (select) => {
  const { relations } = selectShape(select);
  const want = Object.entries(REFUND_EMBED_RELATIONS);
  return Object.keys(relations).length === want.length && want.every(([alias, relation]) => relations[alias] === relation);
};
// refund:transactions!accountbook_refund_links_refund_fkey!inner(…)·expense:transactions!…_expense_fkey(…) 와 refund.transaction_date 필터.
function embedRows(fx, url) {
  const hid = String(url.searchParams.get("household_id") || "").replace(/^eq\./, "");
  const filters = url.searchParams.getAll("refund.transaction_date");
  const gte = filters.find((v) => v.startsWith("gte."))?.slice(4) || "";
  const lt = filters.find((v) => v.startsWith("lt."))?.slice(3) || "";
  const limit = Number(url.searchParams.get("limit") || 0) || Infinity;
  return (fx.db.accountbook_refund_links || [])
    .filter((l) => !hid || l.household_id === hid)
    .map((l) => ({ l, refund: findTx(fx, l.refund_id), expense: findTx(fx, l.expense_id) }))
    .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
    .sort((a, b) => String(a.l.created_at).localeCompare(String(b.l.created_at)) || String(a.l.id).localeCompare(String(b.l.id)))
    .slice(0, limit)
    .map(({ l, refund, expense }) => {
      const shape = selectShape(url.searchParams.get("select"));
      const row = Object.fromEntries(shape.top.map((col) => [col, l[col] ?? null]));
      if (shape.embeds.refund) row.refund = pick(refund, shape.embeds.refund);
      if (shape.embeds.expense) row.expense = pick(expense, shape.embeds.expense);
      return row;
    });
}
function refundDb(fx, { table = true, embed = "ok", linkReads = "ok" } = {}) {
  const log = { requests: [], embeds: [], bulk: [], updates: [] };
  intercept(async ({ url, method, init, forward }) => {
    if (url.hostname !== "mock.supabase.co") return undefined;
    log.requests.push(`${method} ${url.pathname}${decodeURIComponent(url.search)}`);
    if (url.pathname === "/rest/v1/accountbook_refund_links") {
      if (!table) return absent();
      const select = url.searchParams.get("select") || "";
      if (method === "GET" && select.includes("refund:transactions!")) {
        log.embeds.push(decodeURIComponent(url.search));
        if (embed === "fail") return outage();
        if (embed === "relationship" || !relationsMatch(select)) return json({ code: "PGRST200", details: null, hint: null, message: "Could not find a relationship between 'accountbook_refund_links' and 'transactions' in the schema cache" }, 400);
        return json(embedRows(fx, url));
      }
      if (method === "GET" && linkReads === "fail") return outage();
      return undefined;
    }
    if (url.pathname === "/rest/v1/rpc/accountbook_update_transaction_v227") {
      const body = JSON.parse(String(init.body || "{}"));
      const row = findTx(fx, body.p_transaction_id);
      log.updates.push(body.p_transaction_id);
      const locked = row ? guard(fx, row, body.p_patch || {}) : "";
      return locked ? rpcError(locked) : undefined;
    }
    // V22.9.94 C-9: 웹 수정(/my/update·/admin/update)은 조건부 PATCH 로 저장한다. 보호 트리거는 표의 BEFORE UPDATE 라 PATCH 에도 같은 판정으로 걸린다.
    if (method === "PATCH" && url.pathname === "/rest/v1/transactions") {
      const id = String(url.searchParams.get("id") || "").replace(/^eq\./, "");
      const row = findTx(fx, id);
      log.updates.push(id);
      const locked = row ? guard(fx, row, JSON.parse(String(init.body || "{}"))) : "";
      return locked ? rpcError(locked) : undefined;
    }
    if (url.pathname === "/rest/v1/rpc/accountbook_bulk_transactions_v227") {
      const body = JSON.parse(String(init.body || "{}"));
      const ids = (body.p_transaction_ids || []).map(String);
      log.bulk.push(ids);
      const rows = ids.map((id) => fx.db.transactions.find((row) => String(row.id) === id && row.household_id === body.p_household_id));
      if (rows.some((row) => !row)) return rpcError("bulk_transaction_not_found");
      if (body.p_delete) {
        fx.db.transactions = fx.db.transactions.filter((row) => !ids.includes(String(row.id)));
        return json([{ affected: ids.length }]);
      }
      // 한 문장이라 한 행이라도 막히면 전부 되돌아간다.
      for (const row of rows) { const locked = guard(fx, row, body.p_patch || {}); if (locked) return rpcError(locked); }
      for (const row of rows) Object.assign(row, body.p_patch || {});
      return json([{ affected: ids.length }]);
    }
    if (url.pathname === "/rest/v1/rpc/accountbook_delete_transaction_v227") {
      const body = JSON.parse(String(init.body || "{}"));
      const response = await forward();
      if (response.ok) fx.db.accountbook_refund_links = (fx.db.accountbook_refund_links || []).filter((l) => l.expense_id !== body.p_transaction_id && l.refund_id !== body.p_transaction_id);
      return response;
    }
    return undefined;
  });
  log.linkRequests = () => log.requests.filter((line) => /refund_links|refund_review_kept|refund_v22979/.test(line));
  return log;
}

// 화면이 부르는 DB 요청 수와 직렬 깊이(validate-serial-depth-v22916 과 같은 잣대: 12ms 지연, 앞 요청이 끝난 뒤의 요청이 한 단계 깊다).
async function measureDb(task) {
  const state = { calls: 0, depth: 0, completed: 0 };
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const href = typeof input === "string" ? input : input.url;
    if (!String(href).includes("mock.supabase.co")) return inner(input, init);
    const depth = state.completed + 1;
    state.calls += 1;
    state.depth = Math.max(state.depth, depth);
    await new Promise((resolve) => setTimeout(resolve, 12));
    const response = await inner(input, init);
    state.completed = Math.max(state.completed, depth);
    return response;
  };
  try { const result = await task(); return { ...state, result }; } finally { globalThis.fetch = inner; }
}

let adminSeq = 0;
async function adminCookie(fx) {
  adminSeq += 1;
  const response = await app.fetch(new Request(`${BASE}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html", "cf-connecting-ip": `198.51.100.${10 + adminSeq}` },
    body: new URLSearchParams({ password: "qa-admin-pass", return_to: "/backup" }).toString(),
  }), fx.env, ctx);
  return ((response.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
}
async function adminApi(fx, path, method, body) {
  const response = await app.fetch(new Request(`${BASE}${path}`, {
    method,
    headers: { authorization: "Bearer qa-admin-api-token", "content-type": "application/json", accept: "application/json", origin: BASE, "sec-fetch-site": "same-origin" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), fx.env, ctx);
  let data = null;
  try { data = await response.json(); } catch (_) {}
  return { status: response.status, data };
}
async function exportJson(fx, cookie, query) {
  const response = await page(fx, `/admin/export/json?${query}`, { cookie });
  let data = null;
  try { data = JSON.parse(response.html); } catch (_) {}
  return { status: response.status, data };
}
const stableBackup = (data) => { if (!data || typeof data !== "object") return show(data); const copy = { ...data }; delete copy.exported_at; return JSON.stringify(copy); };
async function uploadBackup(fx, cookie, payload, month = MONTH) {
  const form = new FormData();
  const fixed = payload && typeof payload === "object" && payload.exported_at ? { ...payload, exported_at: "2026-10-15T03:00:00.000Z" } : payload;
  form.append("backup_file", new File([JSON.stringify(fixed)], "backup.json", { type: "application/json" }));
  form.append("household_id", HH);
  form.append("month", month);
  const response = await app.fetch(new Request(`${BASE}/backup/select`, { method: "POST", headers: { cookie, origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: form }), fx.env, ctx);
  return { status: response.status, html: await response.text() };
}
const undoItems = (fx) => {
  const row = fx.db.accountbook_settings.find((item) => String(item.key).startsWith("kakao_edit_undo_v4:"));
  try { return JSON.parse(row?.value || "{}").items || []; } catch (_) { return null; }
};
const withoutClock = (items) => (items || []).map((item) => { const copy = { ...item }; delete copy.expires_at; return copy; });

async function scenario(name, task) {
  try {
    await withClock(TODAY, () => fixture(async (fx) => { await task(fx); }));
    record(true, `${name}: 장면이 예외 없이 끝난다`);
  } catch (error) {
    record(false, `${name}: 장면이 예외 없이 끝난다`, String(error?.stack || error).slice(0, 500));
  }
}

const SCREENS = [
  ["home", `/app?month=${MONTH}&household_id=${HH}`],
  ["homeTrend", `/app?month=${MONTH}&household_id=${HH}&trend=monthly`],
  ["homePrev", `/app?month=2026-09&household_id=${HH}`],
  ["budgets", `/budgets?month=${MONTH}&household_id=${HH}`],
  ["budgetAlerts", `/budget-alerts?month=${MONTH}&household_id=${HH}`],
  ["notifications", `/u/api/notifications?household_id=${HH}&month=${MONTH}`],
  ["reports", `/reports?household_id=${HH}&month=${MONTH}`],
  ["reportsWeek", `/reports?household_id=${HH}&month=${MONTH}&range=week`],
  ["analysis", `/my/analysis?household_id=${HH}&month=${MONTH}`],
  ["backupPage", `/my/backup?household_id=${HH}&month=${MONTH}`],
];
const KAKAO = ["이번달", "합계", "남은예산", "지난달 요약", "이번달 수입"];
async function readScreens(fx) {
  const out = Object.create(null);
  for (const [name, path] of SCREENS) { const res = await page(fx, path); out[name] = { status: res.status, html: res.html }; }
  for (const utterance of KAKAO) out[`kakao:${utterance}`] = { status: 200, html: await skill(fx, utterance) };
  return out;
}
const digestScreens = (screens) => Object.fromEntries(Object.entries(screens).map(([name, value]) => [name, `${value.status} ${sha(value.html)}`]));

// ── 1. 계산(요청 없음) ─────────────────────────────────────────────────────────────
{
  // T-12: 트리거 문장 → 이유·코드·문구
  const err = (message) => new Error(`Supabase 400: {"code":"P0001","details":null,"hint":null,"message":"${message}"}`);
  t.deepEq(["refund_link_locked_kind", "refund_link_locked_amount", "refund_link_locked_category", "refund_link_locked_date", "refund_link_locked", "refund_link_locked_zzz", "record_update_failed"].map((m) => call(domain, "refundLinkLockedReason", err(m))), ["kind", "amount", "category", "date", "locked", "locked", ""], "T-12: 트리거 오류 문장에서 이유를 읽는다(모르는 이유는 locked, 다른 오류는 빈 값)");
  t.deepEq(["refund_link_locked_amount", "refund_link_locked", "boom"].map((m) => call(domain, "refundLinkLockedCode", err(m))), ["refund_link_locked_amount", "refund_link_locked", ""], "T-12: 웹 안내 코드(refund_link_locked_<이유>)");
  const kakao = call(domain, "refundLinkLockedKakaoText", "01", "amount");
  t.ok(String(kakao).startsWith("01번 기록은 환불과 연결돼 있어 바꾸지 않았어요. 기록은 그대로예요.") && String(kakao).includes("금액은 연결한 환불 금액보다 작게 바꿀 수 없어요.") && String(kakao).includes("‘환불·환급’에서 풀 수 있어요") && !String(kakao).includes("잠시 후 다시"), "T-12: 카카오 문구는 이유와 푸는 곳을 말하고 ‘잠시 후 다시’를 권하지 않는다");
  for (const code of ["refund_link_locked_kind", "refund_link_locked_amount", "refund_link_locked_category", "refund_link_locked_date"]) {
    const text = String(call(replyTexts, "formatMessage", code) || "");
    t.ok(text.includes("환불과 연결된") && text.includes("‘환불·환급’에서 연결을 먼저 풀어 주세요") && !text.includes("처리하지 못했습니다"), `T-12: formatMessage(${code}) 는 이유별 안내다`);
  }

  // T-12: 일괄 수정에서 트리거가 막을 기록 고르기(상대 기록이 함께 바뀌면 옛 날짜·새 날짜 모두로 본다)
  const rows = new Map(ROWS().map((row) => [row.id, row]));
  const links = LINKS();
  const predict = (ids, patch) => { const result = call(domain, "refundLinkLockedIdsForPatch", { ids, patch, links, rowsById: rows }); return result instanceof Map ? Object.fromEntries(result) : result; };
  t.deepEq(predict([E1, E2], { type: "income" }), { [E1]: "kind" }, "T-12 예측: 연결된 원지출의 구분 변경은 kind, 연결 없는 기록은 고친다");
  t.deepEq(predict([E1], { amount: 30000 }), { [E1]: "amount" }, "T-12 예측: 연결 금액보다 작은 금액은 amount");
  t.deepEq(predict([E1], { amount: 40000 }), {}, "T-12 예측: 연결 금액과 같으면 막지 않는다");
  t.deepEq(predict([R1, E1], { category: "기타" }), { [R1]: "category" }, "T-12 예측: 환급 쪽 분류 변경만 category(원지출 분류는 바꿀 수 있다)");
  t.deepEq(predict([E1, E2], { transaction_date: "2026-10-20" }), { [E1]: "date" }, "T-12 예측: 원지출을 환급보다 늦게 옮기면 date");
  t.deepEq(predict([E1, R1, E2], { transaction_date: "2026-10-20" }), { [E1]: "date" }, "T-12 예측: 짝이 함께 옮겨져도 순서에 따라 막힐 수 있는 쪽(원지출)은 뺀다");
  t.deepEq(predict([R2], { transaction_date: "2027-09-25" }), { [R2]: "date" }, "T-12 예측: 환급을 원지출에서 365일 넘게 옮기면 date");
  t.deepEq(predict(["missing-id"], { type: "income" }), {}, "T-12 예측: 연결이 없는 id 는 막지 않는다");

  // M-7: 차감 항목·반영액·통계
  const rawLinks = [
    { id: "link-1", refund_date: "2026-10-12", amount: 40000, expense_category: "생활", expense_user_id: "user-bin" },
    { id: "link-2", refund_date: "2026-10-14", amount: 20000, expense_category: "가전", expense_user_id: "user-bin" },
    { id: "link-x", refund_date: "2026-13-01", amount: 5000, expense_category: "생활", expense_user_id: "user-bin" },
  ];
  const entries = call(domain, "refundDeductionEntries", rawLinks);
  t.deepEq(plain(entries), [
    { transaction_date: "2026-10-12", amount: 40000, category: "생활", user_id: "user-bin", link_id: "link-1" },
    { transaction_date: "2026-10-14", amount: 20000, category: "가전", user_id: "user-bin", link_id: "link-2" },
  ], "M-7: 연결 → 차감 항목(환급 날짜·원지출 분류·지출자, 날짜가 틀린 연결은 뺀다)");
  t.deepEq(plain(call(domain, "refundDeductionsInRange", entries || [], "2026-10-13", "2026-10-31"))?.map((e) => e.link_id), ["link-2"], "M-7: 기간 안의 차감만 고른다(양 끝 포함)");
  t.deepEq(plain(call(domain, "refundDeductionApplied", 142000, entries || [])), { requested: 60000, applied: 60000, surplus: 0, count: 2 }, "M-7: 지출보다 작은 차감은 모두 반영");
  t.deepEq(plain(call(domain, "refundDeductionApplied", 30000, entries || [])), { requested: 60000, applied: 30000, surplus: 30000, count: 2 }, "M-7: 지출보다 큰 차감은 지출에서 멈추고 남는 몫은 수입으로 둔다");
  const stats = { totals: { income: 2060000, expense: 142000, balance: 1918000 }, categories: [{ category: "생활", income: 0, expense: 100000, total: 100000, count: 1 }, { category: "식비", income: 0, expense: 42000, total: 42000, count: 2 }, { category: "급여", income: 2000000, expense: 0, total: 2000000, count: 1 }, { category: "환급", income: 60000, expense: 0, total: 60000, count: 2 }], daily: { "2026-10-03": { income: 0, expense: 100000, count: 1 } } };
  t.ok(call(domain, "refundAdjustedStats", stats, []) === stats, "M-7: 차감이 없으면 같은 통계 객체를 그대로 돌려준다(플래그 꺼짐과 같은 화면)");
  const adjusted = call(domain, "refundAdjustedStats", stats, entries || []);
  t.deepEq(plain(adjusted?.totals), { income: 2000000, expense: 82000, balance: 1918000 }, "M-7: 지출 −L, 수입 −L, 잔액 그대로");
  t.deepEq(plain(adjusted?.categories?.map((c) => [c.category, c.expense, c.income, c.count])), [["생활", 60000, 0, 1], ["식비", 42000, 0, 2], ["급여", 0, 2000000, 1], ["환급", 0, 0, 2]], "M-7: 원지출 분류에서 빼고(다른 달 원지출의 분류 ‘가전’은 이 달에 없으니 그대로), ‘환급’ 수입을 반영액만큼 줄인다");
  t.deepEq(plain(adjusted?.daily), plain(stats.daily), "M-7: 날짜별 값은 기록 그대로");
  const proto = call(domain, "refundAdjustedStats", { totals: { income: 0, expense: 5000, balance: -5000 }, categories: [{ category: "__proto__", income: 0, expense: 5000, total: 5000, count: 1 }], daily: {} }, [{ transaction_date: "2026-10-01", amount: 2000, category: "__proto__", user_id: "", link_id: "p" }]);
  t.ok(proto?.categories?.[0]?.expense === 3000 && ({}).expense === undefined, "M-7: 분류 이름이 __proto__ 여도 값으로만 뺀다");
  t.deepEq([call(domain, "refundDeductionNote", { applied: 60000 }), call(domain, "refundDeductionNote", { applied: 0 }), call(domain, "refundDeductionNote", null), call(domain, "refundDeductionNote", null, { failed: true })], ["환불 차감 60,000원 반영", "", "", "환불 차감 확인 불가"], "M-7: 화면 문구(반영·없음·확인 불가)");

  // M-7: 예산 계산
  const octRows = ROWS().filter((row) => row.transaction_date.startsWith(MONTH));
  const deductions = [{ transaction_date: "2026-10-12", amount: 40000, category: "생활", user_id: "user-bin" }, { transaction_date: "2026-10-14", amount: 20000, category: "가전", user_id: "user-bin" }];
  const total = [OCT_BUDGET()];
  const base = call(budgetsMod, "budgetSummary", octRows, total);
  t.deepEq(call(budgetsMod, "budgetSummary", octRows, total, { refundDeductions: [] }), base, "M-7 예산: 차감이 없으면 예전 결과와 같다(refundDeduction 칸도 없다)");
  const net = call(budgetsMod, "budgetSummary", octRows, total, { refundDeductions: deductions });
  t.deepEq([net?.expense, net?.budgetedExpense, net?.rate, net?.refundDeduction], [82000, 82000, 82, 60000], "M-7 예산(전체 예산): 사용액 142,000 → 82,000원(82%)");
  const categoryBudgets = [{ id: "b-life", household_id: HH, month: MONTH, category: "생활", amount: 200000 }, { id: "b-food", household_id: HH, month: MONTH, category: "식비", amount: 100000 }];
  const byCategory = call(budgetsMod, "budgetSummary", octRows, categoryBudgets, { refundDeductions: deductions });
  t.deepEq([byCategory?.expense, byCategory?.budgetedExpense, byCategory?.refundDeduction, byCategory?.categoryAlerts?.find((a) => a.category === "생활")?.spent], [82000, 102000, 40000, 60000], "M-7 예산(분류별): 예산 분류(생활)의 사용액만 줄고, 예산 밖 분류(가전)의 차감은 사용률에 넣지 않는다");
  const center = call(budgetsMod, "budgetCenterSummary", octRows, total, { refundDeductions: deductions });
  t.deepEq([center?.stats?.totals?.expense, center?.budget?.budgetedExpense], [82000, 82000], "M-7 예산 센터: 통계와 예산이 같은 차감을 쓴다");
  t.deepEq(plain(call(budgetsMod, "budgetCenterSummary", octRows, total, { refundDeductions: [] })), plain(call(budgetsMod, "budgetCenterSummary", octRows, total)), "M-7 예산 센터: 차감이 없으면 예전 결과와 같다");

  // M-7: 월말 예상(V22.9.79 refundDeductions 입력)과 그 설명 줄
  const outlook = call(outlookMod, "monthSpendingOutlook", { month: MONTH, rows: octRows, today: TODAY, recurring: [], plans: [], budgets: total, refundDeductions: deductions });
  t.eq(outlook?.recorded?.refundDeduction, 60000, "M-7 월말 예상: 연결한 환불을 기록 금액에서 뺀다");
  const lines = call(outlookMod, "spendingOutlookBreakdown", outlook);
  t.ok(JSON.stringify(lines || "").includes("환불 차감 60,000원 반영"), "M-7 월말 예상 설명에 환불 차감 반영 줄이 있다");
  const plainOutlook = call(outlookMod, "monthSpendingOutlook", { month: MONTH, rows: octRows, today: TODAY, recurring: [], plans: [], budgets: total });
  t.ok(!JSON.stringify(call(outlookMod, "spendingOutlookBreakdown", plainOutlook) || "").includes("환불 차감"), "M-7 월말 예상: 차감이 없으면 설명 줄이 없다");

  // M-7: 소비 분석 요약(지출·수입·예산 속도)
  // V22.9.150: 요약을 만들 때도 그릴 때와 같은 시계(TODAY)로 고정한다 — 만들기만 벽시계로 하면 벽시계가 이 장면의 달(2026-10) 앞일 때 아래 ‘이번 달 지출’ 라벨이 서지 않아 정상 화면이 떨어졌다(날짜를 옮겨 돌려 찾음).
  const dashboard = await withClock(TODAY, () => callAsync(challengeMod, "buildReportDashboardSummary", octRows, net || {}, MONTH, { outlook, refundDeductions: deductions }));
  t.deepEq([dashboard?.expense, dashboard?.income, dashboard?.refund?.applied], [82000, 2000000, 60000], "M-7 소비 분석 요약: 지출·수입에서 연결한 환불을 뺀다");
  // V22.9.119 N-13: 요약 칸 이름은 그릴 때의 오늘 기준이다(보는 달이 오늘의 달이면 ‘이번 달 지출’, 아니면 ‘10월 지출’). 시계를 이 장면의 오늘(TODAY = 10월)로
  // 고정해 그리므로 라벨 하나만 단언한다.
  const dashHtml = await withClock(TODAY, () => call(challengeMod, "renderReportDashboard", dashboard || {}));
  t.has(dashHtml, "이번 달 지출 · 환불 차감 60,000원 반영", "M-7 소비 분석 요약 칸에 반영 문구");
  const dashPlain = await callAsync(challengeMod, "buildReportDashboardSummary", octRows, base || {}, MONTH, { outlook: plainOutlook });
  t.ok(dashPlain && !("refund" in dashPlain), "M-7 소비 분석 요약: 차감이 없으면 refund 칸이 없다");

  // T-13: 카카오 삭제·복구 답장 줄
  const note = (count, phase) => call(editSession, "kakaoRefundLinkUndoNoteV4", count, phase);
  t.deepEq([note(undefined, "delete"), note(0, "restore"), note(2, "delete"), note(2, "restore"), note(null, "restore")], ["", "", "\n이 기록에 있던 환불 연결 2건도 함께 풀렸어요. 복구해도 연결은 되살아나지 않아요.", "\n이 기록에 있던 환불 연결 2건은 되살리지 않았어요. 웹 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요.", "\n환불 연결은 확인 불가예요. 연결이 있었다면 웹 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요."], "T-13: 삭제·복구 답장에 붙는 연결 줄(없음·0건은 빈 줄, 못 읽음은 확인 불가)");
  const base1 = String(call(editSession, "kakaoEditDeletedTextV4", ROWS().at(-1), 1) || "");
  t.ok(base1 && call(editSession, "kakaoEditDeletedTextV4", ROWS().at(-1), 1, undefined) === base1 && !base1.includes("환불"), "T-13: 연결 수 칸이 없으면 삭제 답장은 예전과 같다");
}

// ── 2. 플래그 꺼짐: 화면·답장·파일이 V22.9.79 와 같다 ─────────────────────────────────────
const golden = {};
const baseline = {};
for (const flag of [undefined, "0", "false"]) {
  const label = `플래그 ${flag === undefined ? "없음" : `"${flag}"`}`;
  await scenario(label, async (fx) => {
    seed(fx, { flag, links: LINKS() });
    const log = refundDb(fx);
    const screens = await readScreens(fx);
    const values = digestScreens(screens);
    const admin = await adminCookie(fx);
    const full = await exportJson(fx, admin, `household_id=${HH}&range=all`);
    const month = await exportJson(fx, admin, `household_id=${HH}&month=${MONTH}`);
    values.backupFull = `${full.status} ${sha(stableBackup(full.data))}`;
    values.backupMonth = `${month.status} ${sha(stableBackup(month.data))}`;
    const candidate = await uploadBackup(fx, admin, full.data || {});
    values.candidate = `${candidate.status} ${sha(candidate.html)}`;
    const legacy = await page(fx, `/?legacy=1&month=${MONTH}&household_id=${HH}&err=record_update_failed`, { cookie: admin });
    values.legacyErr = `${legacy.status} ${sha(legacy.html)}`;
    // 연결이 없는 기록의 수정·일괄 수정은 예전과 같은 한 번의 요청이다.
    const update = await post(fx, "/my/update", { id: E2, household_id: HH, month: MONTH, type: "expense", amount: "31000", transaction_date: "2026-10-05", memo: "점심", category: "식비", payment_method: "카드" });
    values.myUpdate = `${update.status} ${update.location}`;
    // V22.9.156 B: 관리자 API 일괄 수정은 요청에 가계부(household_id)를 실어야 한다 — 지문(apiBatch)은 가계부를 실은 같은 요청의 답이다(JSON 본문 그대로).
    const batch = await adminApi(fx, "/api/transactions/batch", "PATCH", { ids: [E2], household_id: HH, category: "외식" });
    values.apiBatch = `${batch.status} ${JSON.stringify(batch.data)}`;
    const bulk = await post(fx, "/admin/bulk", new URLSearchParams([["ids", E2], ["household_id", HH], ["month", MONTH], ["bulk_payment_method", "현금"]]), { cookie: admin });
    values.adminBulk = `${bulk.status} ${bulk.location}`;
    const deleted = await skill(fx, "삭제 01번");
    const items = undoItems(fx);
    const restored = await skill(fx, "복구 01번");
    values.kakaoDelete = sha(deleted);
    values.kakaoUndoItem = sha(JSON.stringify(withoutClock(items)));
    values.kakaoRestore = sha(restored);
    if (flag === undefined) {
      Object.assign(golden, values);
      Object.assign(baseline, { screens, values, bulkCalls: log.bulk.length });
    }
    for (const key of Object.keys(FLAG_OFF_GOLDEN)) t.eq(values[key], FLAG_OFF_GOLDEN[key], `${label}: ${key} 가 V22.9.79 와 같다`);
    t.ok(!PRINT_GOLDEN && Object.keys(FLAG_OFF_GOLDEN).length >= Object.keys(values).length || PRINT_GOLDEN, `${label}: 비교한 화면이 빠지지 않았다(${Object.keys(values).length}개)`);
    t.deepEq(log.linkRequests(), [], `${label}: 연결 표·RPC 를 읽지 않는다`);
    t.ok(log.bulk.length === 2 && log.updates.length === 1, `${label}: 연결이 없는 일괄 수정(API·관리자)·수정은 각각 RPC 한 번`);
    t.ok(Array.isArray(items) && items.length === 1 && !("refund_links" in (items[0] || {})), `${label}: 카카오 복구 버퍼에 연결 칸이 없다`);
    t.ok(full.data && !("refund_links" in full.data) && !("refund_links" in (full.data.counts || {})), `${label}: 전체 기간 백업에 refund_links 가 없다`);
    t.lacks(screens.backupPage.html, "환불 연결은 CSV에 담기지 않아요", `${label}: CSV 백업 화면에 연결 안내가 없다`);
  });
}

// ── 3. 플래그 켜짐·연결 없음: 화면·답장이 플래그 꺼짐과 같고 홈 조회는 9회·3단계 ─────────────────────
await scenario("플래그 켜짐·연결 없음", async (fx) => {
  seed(fx, { flag: "1", links: [] });
  const log = refundDb(fx);
  const screens = await readScreens(fx);
  for (const [name, value] of Object.entries(screens)) {
    if (name === "backupPage") continue;
    t.eq(`${value.status} ${sha(value.html)}`, baseline.values?.[name], `연결 없음: ${name} 가 플래그 꺼짐과 같다`);
  }
  t.has(screens.backupPage.html, "환불 연결은 CSV에 담기지 않아요. 복원하면 환불은 다시 ‘확인 대상’이 됩니다.", "T-13: 플래그가 켜지면 CSV 백업 화면이 연결을 담지 않는다고 알린다");
  t.ok(log.embeds.length >= 8, `연결 없음: 화면마다 차감을 한 번씩 읽는다(${log.embeds.length}회)`);
  t.ok(log.embeds.every((line) => /refund\.transaction_date=gte\.20\d\d-\d\d-\d\d/.test(line) && /refund\.transaction_date=lt\.20\d\d-\d\d-\d\d/.test(line) && /household_id=eq\.house-home/.test(line)), "M-7: 차감 읽기는 가계부와 환급 날짜 범위로 좁힌다");
  await page(fx, SCREENS[0][1]);
  const home = await measureDb(() => page(fx, SCREENS[0][1]));
  t.ok(home.result.status === 200 && home.calls <= 9 && home.depth <= 3, `M-7: 플래그를 켜도 이번 달 홈은 DB 9회·3단계 안이다(${home.calls}회·${home.depth}단계)`);
  // 플래그가 켜진 홈은 홈 구성 줄(home-layout:v1:<가계부>:<사용자>)을 따로 읽지 않고 설정 조회 한 번에 합쳐 읽는다.
  fx.db.accountbook_settings.push({ id: "layout-v22980", key: `home-layout:v1:${HH}:user-bin`, value: JSON.stringify({ shortcuts: { order: ["menu", "add", "budgets", "reserve-plans", "smart-tools", "categories"], hidden: ["smart-tools"] } }), created_at: "2026-10-01T00:00:00Z" });
  const before = log.requests.length;
  const layoutOn = await page(fx, SCREENS[0][1]);
  const layoutReads = log.requests.slice(before).filter((line) => line.includes("/rest/v1/accountbook_settings") && line.includes("home-layout:v1:"));
  fx.env.REFUND_LINKS_ENABLED = "0";
  const layoutOff = await page(fx, SCREENS[0][1]);
  fx.env.REFUND_LINKS_ENABLED = "1";
  t.ok(layoutOff.html.includes("<b>바로가기</b><span>5곳</span>") && layoutOn.html.includes("<b>바로가기</b><span>5곳</span>") && sha(layoutOn.html) === sha(layoutOff.html), "M-7: 플래그를 켜도 저장한 홈 구성(숨긴 바로가기)이 플래그 꺼짐과 똑같이 그려진다");
  t.ok(layoutReads.length === 1 && layoutReads[0].includes("key=in.("), `M-7: 홈 구성 줄은 설정 조회 한 번(in.)에 합쳐 읽는다(${layoutReads.length}회)`);
});

// ── 4. 플래그 켜짐·연결 있음: 화면마다 환불 차감 ─────────────────────────────────────────────
await scenario("플래그 켜짐·연결 있음", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  const log = refundDb(fx);
  await page(fx, SCREENS[0][1]);
  const measured = await measureDb(() => page(fx, SCREENS[0][1]));
  const home = measured.result;
  t.ok(home.status === 200 && measured.calls <= 9 && measured.depth <= 3, `M-7 홈: 연결이 있어도 DB 9회·3단계 안이다(${measured.calls}회·${measured.depth}단계)`);
  // V22.9.137 U-13: 들어온 돈·나간 돈 줄은 ‘이번 달 요약’ 카드(지출·수입 칸)로 바뀌었다 — 차감한 지출과 반영 문구는 그 카드에 있다.
  t.has(home.html, "<div><dt>지출</dt><dd><b data-ab-num-unit=\"원\">82,000</b><small>원</small></dd></div>", "M-7 홈: 나간 돈 142,000 → 82,000원(요약 카드의 지출 칸)");
  t.has(home.html, "<p class=\"homeMomLine\">환불 차감 60,000원 반영</p>", "M-7 홈: 지출 아래 반영 문구(요약 카드)");
  t.lacks(home.html, "-142,000원", "M-7 홈: 빼기 전 금액을 나간 돈으로 그리지 않는다");
  const trend = await page(fx, SCREENS[1][1]);
  t.ok(trend.status === 200 && textOf(trend.html).includes("환불 차감 60,000원 반영"), "M-7 홈 월별 흐름: 같은 화면도 반영한다");
  t.ok(trend.html.includes('title="2026-10 · 수입 2,000,000원 · 지출 82,000원"') && trend.html.includes('title="2026-09 · 수입 0원 · 지출 120,000원"'), "M-7 홈 월별 흐름: 달마다 그 달 환급의 차감을 뺀다(9월 130,000 → 120,000)");
  // V22.9.150 홈 개편: 분류는 새 ‘어디에 썼나’ 카드가 보인다. 차감은 예전처럼 원지출 분류에서 빼고(생활 120,000 → 60,000원), 분류 합(102,000)이 요약 카드의 지출(82,000 —
  // 지출보다 큰 환불의 남는 몫은 수입 쪽)과 달라 몫(%)을 말하지 않고 금액만 견준다(예전 59% 는 분류 합 대비였다 — 요약 지출과 다른 분모).
  const homeCats = (home.html.match(/<section class="hv2Card hv2Cats"[\s\S]*?<\/section>/) || [""])[0];
  // V22.9.150: 분류 이름과 금액을 같은 행(<li> 하나) 안에서 대조한다 — 예전 정규식은 </li> 를 넘어가 ‘생활 42,000원 · 다음 행 식비 60,000원’ 인 화면도 통과했다(적용분 Codex).
  const homeCatRows = [...homeCats.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ names: [...m[1].matchAll(/<p class="hv2CatName"><span>([^<]*)<\/span>/g)].map((n) => n[1]), amounts: [...m[1].matchAll(/<b>([^<]*)<\/b>/g)].map((n) => n[1]) }));
  const livingRows = homeCatRows.filter((row) => row.names.includes("생활"));
  t.ok(livingRows.length === 1 && livingRows[0].names.length === 1 && livingRows[0].amounts.join("|") === "60,000원" && !/<small>\d+%<\/small>/.test(homeCats) && homeCats.includes('<p class="hv2CatsNote">환불·돌아온 돈이 있어 몫(%) 대신 금액만 견줘요.</p>'), `M-7 홈 분류: 원지출 분류에서 빼고(생활 행의 금액이 60,000원), 몫이 지출과 맞지 않아 금액만 견준다 — ${homeCats.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)}`);
  const budgets = await page(fx, SCREENS[3][1]);
  // V22.9.151 계획·리포트 개편: 예산 화면의 머리 칸이 ‘남은 예산’ 큰 숫자 카드(pl2Hero)로 바뀌었다 — 차감을 반영한 남은 예산(100,000 − 82,000 = 18,000원)이 큰 숫자,
  //   사용액·사용률은 그 아래 문장(‘예산 100,000원 가운데 82,000원(82%)을 썼어요.’), 반영 문구는 그 아래 덧말이다. 예산 쓴 돈 줄도 82,000 / 100,000원이다.
  t.ok(budgets.html.includes('<b data-ab-num="18000" data-ab-num-unit="원" data-ab-num-label="이번 달 남은 예산">18,000</b>') && budgets.html.includes('<p class="pl2Say has-won">예산 <b>100,000원</b> 가운데 <mark>82,000원</mark>(82%)을 썼어요.</p>') && budgets.html.includes('<span><b data-ab-num-unit="원">82,000</b> / 100,000원</span>'), "M-7 예산: 남은 예산·사용액·사용률이 차감을 반영한다");
  t.has(budgets.html, "<p class=\"pl2Aside has-won\">환불 차감 60,000원 반영</p>", "M-7 예산: 머리 카드에 반영 문구");
  const alerts = await page(fx, SCREENS[4][1]);
  t.ok(alerts.status === 200 && textOf(alerts.html).includes("환불 차감 60,000원 반영"), "M-7 예산 알림: 월 전체 등록액 칸에 반영 문구");
  const notifications = await page(fx, SCREENS[5][1]);
  const listOf = (html) => { try { return JSON.parse(html).notifications || []; } catch (_) { return []; } };
  const offNotes = listOf(baseline.screens?.notifications?.html);
  const notes = listOf(notifications.html);
  t.ok(offNotes.some((n) => String(n.key || "").startsWith("budget-over:")) && !notes.some((n) => String(n.key || "").startsWith("budget-over:")), "M-7 알림: 빼기 전 142% 의 ‘예산 초과’ 알림이 차감 뒤(82%)에는 없다");
  t.ok(notes.some((n) => String(n.key || "").startsWith("budget-") && String(n.body || "").includes("환불 차감 60,000원 반영")), "M-7 알림: 예산 알림 문장에 환불 차감 반영을 붙인다");
  const reports = await page(fx, SCREENS[6][1]);
  // V22.9.151 계획·리포트 개편: 기간 요약이 표지 카드(section#summary — 눈썹 글 ‘지출’ → 큰 숫자)로 바뀌었다. 큰 숫자가 차감을 반영한 지출이다.
  t.ok(/<section class="k2Card rp3Cover" id="summary">[\s\S]*?<p class="k2Eyebrow">지출<\/p>[\s\S]*?<p class="k2Big"><b data-ab-num-unit="원">82,000<\/b><small>원<\/small><\/p>/.test(reports.html), "M-7 리포트: 기간 요약(표지) 지출이 차감을 반영한다");
  t.has(textOf(reports.html), "환불 차감 60,000원 반영", "M-7 리포트: 반영 문구");
  t.has(decode(reports.html), "지출 82,000원 (환불 차감 60,000원 반영)", "M-7 리포트: 공유 문장에도 반영");
  const analysis = await page(fx, SCREENS[8][1]);
  t.has(analysis.html, "이번 달 지출 · 환불 차감 60,000원 반영</span><b>82,000원</b>", "M-7 소비 분석: 요약 칸이 차감을 반영한다");
  t.has(analysis.html, "data-refund-deduction-note", "M-7 소비 분석: 아래 그래프는 기록 그대로라고 알린다");
  const month = await skill(fx, "이번달");
  t.has(month, "지출: 82,000원 · 3건 (환불 차감 60,000원 반영)", "M-7 카카오 이번달: 지출 줄");
  t.has(month, "수입: 2,000,000원", "M-7 카카오 이번달: 수입도 같은 금액만큼 줄인다");
  t.ok(month.includes("• 생활: 60,000원") && month.includes("• 식비: 42,000원") && !month.includes("가전"), "M-7 카카오 이번달: 분류는 원지출 분류에서 빼고 0 아래로 내리지 않는다");
  t.ok(month.includes("52,000원") && month.includes("30,000원"), "M-7 카카오 이번달: 지출자별 합계도 원지출의 지출자에서 뺀다");
  const totalReply = await skill(fx, "합계");
  t.ok(totalReply.includes("지출: 82,000원 (환불 차감 60,000원 반영)") && totalReply.includes("수입: 2,000,000원") && totalReply.includes("잔액: 1,918,000원") && totalReply.includes("1. 생활: 60,000원"), "M-7 카카오 합계: 지출·수입·상위 분류에 반영, 잔액 그대로");
  const remain = await skill(fx, "남은예산");
  t.ok(remain.includes("사용 금액: 82,000원 (환불 차감 60,000원 반영)") && remain.includes("남은 예산: 18,000원") && remain.includes("사용률: 82%"), "M-7 카카오 남은예산: 사용액·남은 예산·사용률");
  const last = await skill(fx, "지난달 요약");
  t.has(last, "지출: 120,000원 · 2건 (환불 차감 10,000원 반영)", "M-7 카카오 지난달: 그 달 환급의 차감만 뺀다");
  const prevHome = await page(fx, SCREENS[2][1]);
  t.has(prevHome.html, "<div><dt>지출</dt><dd><b data-ab-num-unit=\"원\">120,000</b><small>원</small></dd></div>", "M-7 홈(지난달): 9월 환급 차감만 반영(요약 카드의 지출 칸)");
  t.ok(log.embeds.length >= 10, "M-7: 화면마다 차감을 읽었다");
});

// ── 5. 플래그 켜짐·연결을 못 읽음: ‘확인 불가’, 금액은 기록 그대로 ─────────────────────────────────
await scenario("플래그 켜짐·차감 읽기 실패", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  refundDb(fx, { embed: "fail" });
  const home = await page(fx, SCREENS[0][1]);
  // V22.9.137 U-13: 지출 합계와 ‘확인 불가’ 는 ‘이번 달 요약’ 카드에 있다(예전 나간 돈 줄의 -142,000원 자리).
  t.ok(home.status === 200 && home.html.includes("<div><dt>지출</dt><dd><b data-ab-num-unit=\"원\">142,000</b><small>원</small></dd></div>") && home.html.includes("<p class=\"homeMomLine\">환불 차감 확인 불가</p>"), "M-7 실패: 홈은 열리고 기록 그대로 + ‘환불 차감 확인 불가’");
  const budgets = await page(fx, SCREENS[3][1]);
  // V22.9.151 계획·리포트 개편: 예산 화면은 머리 카드의 문장이 차감을 못 읽었다고 말하고(남은 예산·사용률이 차감 전 금액으로 셈한 값이라고), 예산 쓴 돈 줄은 기록 그대로(142,000 / 100,000원)다.
  //   반영 문구(‘환불 차감 N원 반영’)는 없다 — 남은 예산이 있다고 단정하지 않는다(시안 재검토 고침).
  t.ok(budgets.status === 200 && budgets.html.includes('<p class="pl2Say">환불 차감을 확인하지 못했어요. 남은 예산과 사용률은 차감 전 금액으로 셈한 값이에요.') && budgets.html.includes('<span><b data-ab-num-unit="원">142,000</b> / 100,000원</span>') && !budgets.html.includes("환불 차감 60,000원 반영"), "M-7 실패: 예산 화면은 기록 그대로 + 확인 불가");
  const reports = await page(fx, SCREENS[6][1]);
  // V22.9.151 계획·리포트 개편: 표지의 큰 숫자가 기록 그대로(142,000원)이고 ‘환불 차감 전’ 꼬리표가 붙는다. 지난 기간과 견주지 않고, 덧말이 ‘환불 차감 확인 불가’ 다.
  t.ok(reports.status === 200 && reports.html.includes('<p class="k2Big"><b data-ab-num-unit="원">142,000</b><small>원</small><em class="rp3BigTag">환불 차감 전</em></p>') && reports.html.includes('<p class="rp3Say">환불 차감을 확인하지 못해 지난 기간과 견주지 않아요.</p>') && textOf(reports.html).includes("환불 차감 확인 불가"), "M-7 실패: 리포트는 기록 그대로 + 확인 불가");
  const month = await skill(fx, "이번달");
  t.ok(month.includes("지출: 142,000원 · 3건") && month.includes("환불 차감은 확인하지 못해 기록 그대로예요.") && !month.includes("환불 차감 0원"), "M-7 실패: 카카오 이번달은 기록 그대로 + 못 읽었다고 말한다");
  const total = await skill(fx, "합계");
  t.ok(total.includes("지출: 142,000원") && total.includes("환불 차감은 확인하지 못해 기록 그대로예요."), "M-7 실패: 카카오 합계도 못 읽었다고 말한다");
  const remain = await skill(fx, "남은예산");
  t.has(remain, "사용 금액: 142,000원 (환불 차감 확인 불가)", "M-7 실패: 남은예산은 확인 불가를 붙인다");
});

// ── 6. 플래그 켜짐·표 없음(DDL 적용 전): 안내 없이 기록 그대로 ───────────────────────────────────
await scenario("플래그 켜짐·표 없음", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  refundDb(fx, { table: false });
  const screens = await readScreens(fx);
  for (const [name, value] of Object.entries(screens)) {
    if (name === "backupPage") continue;
    t.eq(`${value.status} ${sha(value.html)}`, baseline.values?.[name], `표 없음: ${name} 가 플래그 꺼짐과 같다`);
  }
});

// ── 7. T-12: 연결 보호 트리거에 막힌 수정 ──────────────────────────────────────────────────
await scenario("T-12 수정 안내", async (fx) => {
  seed(fx, { flag: "1", rows: [...ROWS(), tx(R3, "user-bin", "income", 10000, "환급", "저녁 환불", TODAY)], links: [...LINKS(), linkRow("link-3", K1, R3, 10000, "2026-10-15T04:00:00Z")] });
  const log = refundDb(fx);
  const kakao = await skill(fx, "수정 01번 금액 5000");
  t.ok(kakao.includes("01번 기록은 환불과 연결돼 있어 바꾸지 않았어요") && kakao.includes("금액은 연결한 환불 금액보다 작게 바꿀 수 없어요") && !kakao.includes("잠시 후 다시 보내 주세요"), `T-12 카카오: 막힌 이유와 푸는 곳을 말한다(${kakao.split("\n")[0]})`);
  t.eq(findTx(fx, K1)?.amount, 12000, "T-12 카카오: 기록은 그대로");
  const my = await post(fx, "/my/update", { id: E1, household_id: HH, month: MONTH, type: "expense", amount: "30000", transaction_date: "2026-10-03", memo: "쿠팡 주문", category: "생활", payment_method: "카드" });
  t.ok(my.status === 303 && my.location.includes("err=refund_link_locked_amount"), `T-12 /my/update: 이유별 코드로 돌려보낸다(${my.location})`);
  // 홈의 기록 수정 칸(home-sections v8-edit)은 /admin/update 로 보내고 return_to 로 홈에 돌아온다.
  const home = await post(fx, "/admin/update", { id: E1, household_id: HH, month: MONTH, type: "expense", amount: "30000", transaction_date: "2026-10-03", memo: "쿠팡 주문", category: "생활", payment_method: "카드", return_to: `/app?month=${MONTH}&household_id=${HH}` });
  t.ok(home.status === 303 && home.location.startsWith("/app?") && home.location.includes("err=refund_link_locked_amount"), `T-12 홈 수정: 홈으로 이유별 코드를 들고 돌아온다(${home.location})`);
  const homePage = await page(fx, home.location);
  t.has(textOf(homePage.html), "환불과 연결된 기록이라 금액을 연결한 금액보다 작게 바꾸지 않았습니다.", "T-12 홈 수정: 화면에 이유가 보인다");
  t.lacks(textOf(homePage.html), "요청을 처리하지 못했습니다", "T-12 홈 수정: 일반 실패 문장이 아니다");
  const adminForm = await post(fx, "/admin/update", { id: R1, household_id: HH, month: MONTH, type: "income", amount: "40000", transaction_date: "2026-10-12", memo: "쿠팡 환불", category: "기타수입", payment_method: "카드" });
  t.ok(adminForm.status === 303 && adminForm.location.includes("err=refund_link_locked_category"), `T-12 관리자 수정: 환급 분류 변경은 refund_link_locked_category(${adminForm.location})`);
  const admin = await adminCookie(fx);
  const legacy = await page(fx, `/?legacy=1&month=${MONTH}&household_id=${HH}&err=refund_link_locked_category`, { cookie: admin });
  t.ok(legacy.html.includes("<div class=\"error\">환불과 연결된 환급 기록이라 분류를 바꾸지 않았습니다.") && !legacy.html.includes("<div class=\"error\">refund_link_locked_category</div>"), "T-12 관리자 화면: 코드가 아니라 안내 문장을 보인다");
  const single = await adminApi(fx, `/api/transactions/${E1}`, "PATCH", { type: "income" });
  t.ok(single.status === 409 && single.data?.error === "refund_link_locked" && single.data?.reason === "kind", `T-12 API 수정: 409·이유 kind(${single.status} ${show(single.data)})`);
  t.ok(log.updates.length >= 4, "T-12: 수정 요청은 모두 트리거(흉내)를 거쳤다");
});

await scenario("T-12 일괄 수정 건너뛰기", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  const log = refundDb(fx);
  // V22.9.156 B: 일괄 수정은 요청에 가계부(household_id)를 실어야 한다(아래 셋 모두).
  const batch = await adminApi(fx, "/api/transactions/batch", "PATCH", { ids: [E1, R1, E2], household_id: HH, transaction_date: "2026-10-20" });
  t.ok(batch.status === 200 && batch.data?.ok === true && batch.data?.updatedCount === 2 && batch.data?.skippedCount === 1 && batch.data?.skipped?.[0]?.id === E1 && batch.data?.skipped?.[0]?.reason === "date", `T-12 API 일괄: 막힌 원지출만 빼고 고친다(${show(batch.data)})`);
  t.deepEq([findTx(fx, E1)?.transaction_date, findTx(fx, R1)?.transaction_date, findTx(fx, E2)?.transaction_date], ["2026-10-03", "2026-10-20", "2026-10-20"], "T-12 API 일괄: 고친 기록과 그대로인 기록");
  t.ok(log.bulk.length === 2 && log.bulk[1].length === 2 && !log.bulk[1].includes(E1), "T-12 API 일괄: 첫 요청이 막히면 연결을 읽고 막힌 기록을 뺀 한 번만 다시 보낸다");
  const all = await adminApi(fx, "/api/transactions/batch", "PATCH", { ids: [E1], household_id: HH, type: "income" });
  t.ok(all.status === 409 && all.data?.error === "refund_link_locked" && all.data?.reason === "kind", `T-12 API 일괄: 모두 막히면 409(${show(all.data)})`);
  const admin = await adminCookie(fx);
  const bulk = await post(fx, "/admin/bulk", new URLSearchParams([["ids", E1], ["ids", E2], ["household_id", HH], ["month", MONTH], ["bulk_quick_type", "income"]]), { cookie: admin });
  t.ok(bulk.status === 303 && bulk.decoded.replace(/[+]/g, " ").includes("선택한 2건 중 1건을 수정했습니다. 환불과 연결돼 바꿀 수 없는 1건은 그대로 두었습니다."), `T-12 관리자 일괄: 몇 건을 뺐는지 알린다(${bulk.decoded.replace(/[+]/g, " ").slice(0, 160)})`);
  t.deepEq([findTx(fx, E1)?.type, findTx(fx, E2)?.type], ["expense", "income"], "T-12 관리자 일괄: 연결 없는 기록만 바뀐다");
  const none = await post(fx, "/admin/bulk", new URLSearchParams([["ids", E1], ["household_id", HH], ["month", MONTH], ["bulk_quick_type", "income"]]), { cookie: admin });
  t.ok(none.status === 303 && none.decoded.replace(/[+]/g, " ").includes("환불과 연결된 기록이 있어 아무것도 바꾸지 않았습니다."), "T-12 관리자 일괄: 모두 막히면 아무것도 바꾸지 않았다고 알린다");
});

await scenario("T-12 일괄 수정·연결 읽기 실패", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  const log = refundDb(fx, { linkReads: "fail" });
  const batch = await adminApi(fx, "/api/transactions/batch", "PATCH", { ids: [E1, E2], household_id: HH, type: "income" });
  t.ok(batch.status === 409 && batch.data?.error === "refund_link_locked" && log.bulk.length === 1, `T-12: 막힌 기록을 가려내지 못하면 다시 보내지 않고 아무것도 바꾸지 않는다(${batch.status})`);
  t.deepEq([findTx(fx, E1)?.type, findTx(fx, E2)?.type], ["expense", "expense"], "T-12: 연결 읽기 실패 때 두 기록 모두 그대로");
});

// ── 8. T-13: 백업·복구·카카오 복구 ─────────────────────────────────────────────────────────
await scenario("T-13 JSON 백업", async (fx) => {
  const old = [tx(EOLD, "user-bin", "expense", 15000, "생활", "작년 주문", "2025-12-20"), tx(ROLD, "user-bin", "income", 5000, "환급", "작년 환불", "2025-12-28")];
  seed(fx, { flag: "1", rows: [...ROWS(), ...old], links: [...LINKS(), linkRow("link-old", EOLD, ROLD, 5000, "2025-12-28T01:00:00Z")] });
  refundDb(fx);
  const admin = await adminCookie(fx);
  const full = await exportJson(fx, admin, `household_id=${HH}&range=all`);
  t.ok(full.status === 200 && full.data?.refund_links && Array.isArray(full.data.refund_links[HH]), "T-13: 전체 기간 백업에 가계부별 refund_links 가 있다");
  t.deepEq((full.data?.refund_links?.[HH] || []).map((l) => [l.id, l.expense_id, l.refund_id, l.amount]), [["link-old", EOLD, ROLD, 5000], ["link-9", E9, R9, 10000], ["link-1", E1, R1, 40000], ["link-2", E0, R2, 20000]], "T-13: 연결은 거래 id 쌍과 금액으로 담는다(만든 순서)");
  t.eq(full.data?.counts?.refund_links, 4, "T-13: counts 에 연결 수");
  t.ok((full.data?.notes || []).some((line) => line.includes("환불 연결(refund_links)") && line.includes("되살리지 않습니다")), "T-13: 백업 설명에 복구가 연결을 되살리지 않는다고 적는다");
  const year = await exportJson(fx, admin, `household_id=${HH}&range=all&year=2026`);
  t.deepEq((year.data?.refund_links?.[HH] || []).map((l) => l.id), ["link-9", "link-1", "link-2"], "T-13: 연도별 백업은 그해 거래와 이어진 연결만 담는다");
  const month = await exportJson(fx, admin, `household_id=${HH}&month=${MONTH}`);
  t.ok(month.status === 200 && !("refund_links" in (month.data || {})) && (month.data?.notes || []).some((line) => line.includes("달별 백업에는 환불 연결을 담지 않습니다")), "T-13: 달별 백업은 연결을 담지 않는다고 적는다");
});

await scenario("T-13 JSON 백업·연결 읽기", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  refundDb(fx, { linkReads: "fail" });
  const admin = await adminCookie(fx);
  const failed = await exportJson(fx, admin, `household_id=${HH}&range=all`);
  t.ok(failed.status === 503 && failed.data?.error === "backup_read_failed", `T-13: 연결을 못 읽으면 일부가 빈 백업을 만들지 않는다(${failed.status})`);
});

await scenario("T-13 JSON 백업·표 없음", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  refundDb(fx, { table: false });
  const admin = await adminCookie(fx);
  const full = await exportJson(fx, admin, `household_id=${HH}&range=all`);
  t.ok(full.status === 200 && Array.isArray(full.data?.refund_links?.[HH]) && full.data.refund_links[HH].length === 0 && full.data.counts?.refund_links === 0, "T-13: 연결 표가 없으면(적용 전) 빈 목록으로 담는다");
});

await scenario("T-13 복구 후보 화면", async (fx) => {
  seed(fx, { flag: "1", links: LINKS() });
  refundDb(fx);
  const admin = await adminCookie(fx);
  const full = await exportJson(fx, admin, `household_id=${HH}&range=all`);
  fx.db.transactions = fx.db.transactions.filter((row) => ![E1, R1].includes(row.id));
  fx.db.accountbook_refund_links = fx.db.accountbook_refund_links.filter((l) => l.id !== "link-1");
  const candidate = await uploadBackup(fx, admin, full.data || {});
  t.ok(candidate.status === 200 && candidate.html.includes("data-backup-refund-links") && textOf(candidate.html).includes("백업에 환불 연결 3건이 담겨 있어요. 이 달 복구 후보와 이어진 연결은 1건이에요.") && textOf(candidate.html).includes("연결은 되살리지 않아요"), "T-13: 복구 후보 화면이 후보와 이어진 연결 수와 되살리지 않는다는 사실을 알린다");
  const plainPayload = { ...(full.data || {}) };
  delete plainPayload.refund_links;
  const without = await uploadBackup(fx, admin, plainPayload);
  t.ok(without.status === 200 && !without.html.includes("data-backup-refund-links"), "T-13: 연결이 없는 백업이면 안내가 없다");
});

await scenario("T-13 카카오 삭제·복구", async (fx) => {
  seed(fx, { flag: "1", rows: [...ROWS(), tx(R3, "user-bin", "income", 10000, "환급", "저녁 환불", TODAY)], links: [linkRow("link-3", K1, R3, 10000, "2026-10-15T04:00:00Z")] });
  refundDb(fx);
  const deleted = await skill(fx, "삭제 01번");
  t.ok(deleted.includes("01번 기록을 삭제했어요") && deleted.includes("이 기록에 있던 환불 연결 1건도 함께 풀렸어요. 복구해도 연결은 되살아나지 않아요."), `T-13 카카오 삭제: 연결이 함께 풀렸다고 말한다(${deleted.split("\n").at(-1)})`);
  t.ok(undoItems(fx)?.[0]?.refund_links === 1 && fx.db.accountbook_refund_links.length === 0 && !findTx(fx, K1), "T-13 카카오 삭제: 버퍼에 연결 수를 적고, 기록과 연결은 지워졌다");
  const restored = await skill(fx, "복구 01번");
  t.ok(restored.includes("기록을 복구했어요") && restored.includes("이 기록에 있던 환불 연결 1건은 되살리지 않았어요. 웹 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요."), `T-13 카카오 복구: 연결 없이 되살렸다고 말한다(${restored.split("\n").at(-1)})`);
  t.ok(findTx(fx, K1) && fx.db.accountbook_refund_links.length === 0, "T-13 카카오 복구: 기록만 돌아오고 연결은 없다(환급은 다시 확인 대상)");
});

await scenario("T-13 카카오 삭제·연결 읽기 실패", async (fx) => {
  seed(fx, { flag: "1", rows: [...ROWS(), tx(R3, "user-bin", "income", 10000, "환급", "저녁 환불", TODAY)], links: [linkRow("link-3", K1, R3, 10000, "2026-10-15T04:00:00Z")] });
  refundDb(fx, { linkReads: "fail" });
  const deleted = await skill(fx, "삭제 01번");
  t.ok(deleted.includes("01번 기록을 삭제했어요") && deleted.includes("환불 연결이 있었는지 확인하지 못했어요."), "T-13: 연결 수를 못 읽어도 삭제는 하고, 못 읽었다고 말한다");
  t.ok(undoItems(fx)?.[0]?.refund_links === null, "T-13: 버퍼에는 0 이 아니라 null(확인 불가)");
  const restored = await skill(fx, "복구 01번");
  t.has(restored, "환불 연결은 확인 불가예요.", "T-13: 복구 답장도 확인 불가라고 말한다");
});

{
  const counted = [];
  const stop = intercept(({ url }) => { if (url.hostname === "mock.supabase.co") { counted.push(url.pathname); return json([]); } return undefined; });
  try {
    const env = { REFUND_LINKS_ENABLED: "1", SUPABASE_URL: "https://mock.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "qa" };
    const income = await callAsync(feature, "refundLinkCountForRow", env, HH, { id: S1, type: "income", category: "급여" });
    const off = await callAsync(feature, "refundLinkCountForRow", {}, HH, { id: E1, type: "expense", category: "생활" });
    const expense = await callAsync(feature, "refundLinkCountForRow", env, HH, { id: E1, type: "expense", category: "생활" });
    t.deepEq([income, off, expense, counted.length], [undefined, undefined, 0, 1], "T-13: 환급이 아닌 수입·플래그 꺼짐은 연결을 읽지 않고, 지출은 한 번 읽는다");
  } finally { stop(); }
}

// ── 9. /ready: 표 점검은 차감 읽기와 같은 내장 조회 ───────────────────────────────────────────────
await scenario("/ready 내장 조회", async (fx) => {
  seed(fx, { flag: "1" });
  const log = refundDb(fx);
  intercept(({ url }) => (/^\/rest\/v1\/rpc\/accountbook_(?:link|unlink)_refund_v22979$/.test(url.pathname) ? rpcError("refund_link_input_invalid") : undefined));
  const ok = await app.fetch(new Request(`${BASE}/ready`), fx.env, ctx).then((r) => r.json()).catch(() => ({}));
  // V22.9.151 적용분 Codex 재검토(검사): 글이 들어 있는지만 보면 관계 이름 뒤에 다른 글이 붙어도 통과했다 — 관계를 갈라 SQL 의 외래키와 정확히 견준다.
  t.ok(refundFkey("refund_id") === "accountbook_refund_links_refund_fkey" && refundFkey("expense_id") === "accountbook_refund_links_expense_fkey", `/ready: 환불 연결 표를 만드는 SQL 에서 외래키 이름 둘을 읽었다 (${refundFkey("refund_id") || "없음"} · ${refundFkey("expense_id") || "없음"})`);
  t.ok(ok.refund_links?.table === "ok" && log.embeds.length > 0 && log.embeds.every((line) => relationsMatch(new URLSearchParams(line.replace(/^\?/, "")).get("select"))), "/ready: 표 점검이 외래키 이름으로 붙여 읽는다(관계가 SQL 의 외래키와 정확히 같다)");
});
await scenario("/ready 외래키 이름 다름", async (fx) => {
  seed(fx, { flag: "1" });
  refundDb(fx, { embed: "relationship" });
  const data = await app.fetch(new Request(`${BASE}/ready`), fx.env, ctx).then((r) => r.json()).catch(() => ({}));
  t.ok(data.refund_links?.table === "error" && data.refund_links?.available === false, "/ready: 외래키 이름이 달라 붙여 읽지 못하면 table error(플래그를 켜기 전에 보인다)");
});

// ── 10. T-11 검토용 SQL ───────────────────────────────────────────────────────────────────
{
  const read = (rel) => { const path = new URL(`../${rel}`, import.meta.url); return existsSync(path) ? readFileSync(path, "utf8") : ""; };
  const apply = read("migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql");
  const rollback = read("migrations/V22_9_79_REFUND_LINKS_ROLLBACK_REVIEW_ONLY.sql");
  const fn = apply.match(/CREATE FUNCTION public\.accountbook_refund_review_kept_cleanup_v22980\(\)[\s\S]*?\$body\$;/)?.[0] || "";
  t.ok(/RETURNS trigger/.test(fn) && /SECURITY DEFINER/.test(fn) && /SET search_path = pg_catalog, pg_temp/.test(fn), "T-11: 정리 함수는 SECURITY DEFINER·고정 search_path 트리거 함수");
  t.has(fn, "DELETE FROM public.accountbook_settings WHERE key = 'refund_review_kept:' || OLD.id::text;", "T-11: 지운 가계부의 refund_review_kept:<가계부 id> 한 줄만 지운다");
  t.ok(/CREATE TRIGGER refund_review_kept_cleanup_v22980\s+AFTER DELETE ON public\.households\s+FOR EACH ROW EXECUTE FUNCTION public\.accountbook_refund_review_kept_cleanup_v22980\(\);/.test(apply), "T-11: households 행이 지워질 때(같은 트랜잭션) 실행된다");
  t.has(apply, "REVOKE ALL ON FUNCTION public.accountbook_refund_review_kept_cleanup_v22980() FROM PUBLIC, anon, authenticated;", "T-11: 정리 함수는 누구에게도 실행 권한을 주지 않는다");
  const at = apply.indexOf("CREATE FUNCTION public.accountbook_refund_review_kept_cleanup_v22980");
  t.ok(at > apply.indexOf("RAISE EXCEPTION 'v22979_review_only_refund_links_approval_required'") && at < apply.indexOf("COMMIT;"), "T-11: 새 절도 RAISE 가드 뒤·COMMIT 앞(한 트랜잭션)");
  const dropTrigger = rollback.indexOf("DROP TRIGGER IF EXISTS refund_review_kept_cleanup_v22980 ON public.households;");
  const dropFunction = rollback.indexOf("DROP FUNCTION IF EXISTS public.accountbook_refund_review_kept_cleanup_v22980();");
  t.ok(dropTrigger > 0 && dropFunction > dropTrigger && dropFunction < rollback.indexOf("COMMIT;") && dropTrigger > rollback.indexOf("RAISE EXCEPTION 'v22979_review_only_refund_links_rollback_approval_required'"), "T-11: 되돌리기 SQL 이 트리거 → 함수 순서로 지운다(가드 뒤)");
  const applied = read("docs/db-review/v22961/10_APPLY_LIFECYCLE_REVIEW_ONLY.sql");
  t.eq(createHash("sha256").update(applied).digest("hex"), "e1ed86ea4e191e46c880e4d33012e7d1451e022b34e7f285c6dcc0e2f75005a1", "T-11: 적용된 V22.9.61 수명 SQL(삭제 키 목록)은 그대로다");
}

// ── T-40: 정산 완료 이력의 ‘완료일’은 한국 날짜다(저장 값은 UTC 시각 그대로) ──────────────────────────────
await scenario("T-40 완료 이력", async (fx) => {
  seed(fx, { flag: undefined });
  const done = [["2026-05", "2026-10-14T23:30:00+09:00"], ["2026-06", "2026-06-30"], ["2026-07", "2026-10-31T15:00:00.000Z"], ["2026-08", "2026-10-14T14:59:59.999Z"], ["2026-09", "2026-10-14T15:30:00.000Z"]];
  fx.db.accountbook_settings.push({ id: "hist-v22980-t40", key: `settlement_history:${HH}`, value: JSON.stringify(done.map(([month, completedAt], i) => ({ id: `settle-t40-${i}`, month, mode: "equal", total_expense: 1000, participant_count: 2, completed_at: completedAt }))), created_at: "2026-10-14T15:30:00Z" });
  const summary = await page(fx, `/settlement-summary?month=${MONTH}&household_id=${HH}`);
  t.has(summary.html, "<td>2026-10-15</td><td>2026-09</td>", "T-40: 한국 시각 10-15 00:30(UTC 10-14 15:30) 에 끝낸 정산은 완료일 2026-10-15");
  t.lacks(summary.html, "<td>2026-10-14</td><td>2026-09</td>", "T-40: 완료일이 UTC 날짜(전날)로 보이지 않는다");
  t.has(summary.html, "<td>2026-10-14</td><td>2026-08</td>", "T-40: 한국 시각 23:59 완료는 그날");
  t.has(summary.html, "<td>2026-11-01</td><td>2026-07</td>", "T-40: 한국 시각 11-01 00:00 완료는 다음 달 1일");
  t.has(summary.html, "<td>2026-06-30</td><td>2026-06</td>", "T-40: 시간대가 없는 옛 값은 앞 10글자 그대로");
  t.has(summary.html, "<td>2026-10-14</td><td>2026-05</td>", "T-40: +09:00 이 적힌 값은 그 날짜 그대로");
});

if (PRINT_GOLDEN) {
  console.log(JSON.stringify(golden, null, 2));
  process.exit(0);
}
if (SOFT) {
  console.log(`V22.9.80 환불 연결 후속 검사: 검사 ${checks}개 중 ${failures.length}개 실패(V22980_SOFT=1)`);
  for (const line of failures) console.log(`  ✗ ${line}`);
  process.exit(0);
}
if (failures.length) {
  console.error(`V22.9.80 환불 연결 후속 검사: ${failures.length} of ${checks} checks failed`);
  for (const line of failures) console.error(` - ${line}`);
  process.exit(1);
}
console.log(`V22.9.80 환불 연결 후속(T-11·T-12·T-13·T-40·M-7) 검사 통과 (${checks} checks)`);
