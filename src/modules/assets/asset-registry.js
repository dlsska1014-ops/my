// V22.9.40 A3(감사 U9): 홈 스타일시트(MOBILE_V81_CSS)의 수정 폼 라벨 색·다크 읽기 전용 칸이 바뀌어 주소를 v22919 → v22940 으로
// 올렸다. 옛 주소(v22919)는 V22.9.85 옛 주소 정리로 뺐다(validate-immutable-asset-addresses-v2299 RETIRED).
// V22.9.79: 일곱 자산의 바이트가 바뀌어 주소를 모두 v22979 로 올렸다 — 홈 스타일시트·셸 CSS(F-4 좁은 화면 넘침, F-10 관리자 백업 다크 대비),
// 홈 스크립트·홈 셸(F-8 날짜 칩 KST, 웹·카카오 같은 입력 해석), 검색·V5 번들(웹 화면 결함), 예산 미리 보기(분류 낱말 첫 글자 거름).
// 옛 주소(mobile-home-v22940.css·mobile-home(-shell)-v22978.js·accountbook-shell-v22947.css·accountbook-search-v22937.js·
// accountbook-v5-v22951.js·accountbook-budget-preview-v22953.js)는 V22.9.85 옛 주소 정리로 뺐다(운영 V22.9.78 까지만 쓰였다).
// V22.9.80: 네 자산의 바이트가 바뀌어 주소를 v22980 으로 올렸다 — 분류 규칙(T-16 낱말 속 분류 낱말), 홈 스크립트·홈 셸(T-15 등록 결제수단
// 낱말 끝·T-17 띄어 쓴 금액·T-18 저장 때 분류), V5 번들(T-33 사이드바 달력 KST). 옛 주소(ab-category-rules-v22976.js·
// mobile-home(-shell)-v22979.js·accountbook-v5-v22979.js)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.90(사용자 피드백 2026-10-30): 세 자산의 바이트가 바뀌어 주소를 v22990 으로 올렸다 — 홈 스크립트·홈 셸(한 줄 입력을 한글 조합 중에도 읽기),
// V5 번들(삭제를 바로 보내기·삭제 알림 ‘되돌리기’ 5초). 옛 주소(mobile-home(-shell)-v22986.js·accountbook-v5-v22987.js)의 바이트는
// AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.93(출시 전 입력 시험): 세 자산의 바이트가 바뀌어 주소를 v22993 으로 올렸다 — 홈 스크립트·홈 셸(공유 입력 해석의 날짜 말투·점 자릿수·낱말 경계),
// 분류 규칙(낱말 더함, /assets/ab-category-rules 는 nlu/category-rules.js 에 주소가 있다). 옛 주소(mobile-home(-shell)-v22990.js·ab-category-rules-v22980.js)의
// 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.93(Aside 전체 검수 피드백): 두 자산을 더 올렸다 — V5 번들(권한 없는 행 이름·역할 한글·긴 내용 안내), 목표(금액을 적은 그대로 서버가 판정).
// 옛 주소(accountbook-v5-v22990.js·accountbook-goals-v22946.js)의 바이트도 AB_HISTORICAL_RUNTIME_ASSETS 에 남는다.
// V22.9.93(Aside 2차 검수 피드백): 셸 CSS 도 올렸다 — 빠른 입력 버튼 글자 조각, 좁은 폭의 달 입력칸, 다크의 상태 배지.
// 옛 주소(accountbook-shell-v22987.css)의 바이트도 AB_HISTORICAL_RUNTIME_ASSETS 에 남는다.
// V22.9.95(안내·해석): 세 자산의 바이트가 바뀌어 주소를 v22995 로 올렸다 — 홈 스크립트·홈 셸(폭 0 글자·전각 글자 정리, 외화 금액 되묻기
// foreignCurrencyAmountIn), 분류 규칙(R-16 예외 낱말: 운동화·충전기·참기름·들기름·버스킹). 옛 주소(mobile-home(-shell)-v22993.js·
// ab-category-rules-v22993.js, 운영 V22.9.93·94 가 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
const MOBILE_HOME_CSS_ASSET_PATH = "/assets/mobile-home-v229138.css";
// V22.9.149: 정기 수입·지출 화면 CSS(recurring-screen-css.js). 바이트를 바꾸면 주소를 올린다.
const RECURRING_SCREEN_CSS_ASSET_PATH = "/assets/recurring-v229149.css";
// V22.9.150: 홈 개편(2판 홈) 화면 CSS(home-v2-css-v229150.js)와 홈 스크립트(client/home-v2-main-v229150.js). 바이트를 바꾸면 주소를 올린다.
const HOME_V2_CSS_ASSET_PATH = "/assets/home-v229150.css";
const HOME_V2_JS_ASSET_PATH = "/assets/home-v229150.js";
// V22.9.151: 계획(예산)·리포트 개편의 화면 CSS(ledger-kit-css-v229151.js). 바이트를 바꾸면 주소를 올린다.
const LEDGER_KIT_CSS_ASSET_PATH = "/assets/ledger-v229151.css";
// V22.9.151: 리포트 개편(/reports·/annual)의 화면 CSS(report-css-v229151.js — 공용 조각은 위 ledger 파일 것을 함께 싣는다). 바이트를 바꾸면 주소를 올린다.
const REPORT_CSS_ASSET_PATH = "/assets/report-v229160.css";
// V22.9.184: 소비 분석의 월급날 기준 보기 CSS(payday-view-css-v229184.js). 바이트를 바꾸면 주소를 올린다.
const PAYDAY_VIEW_CSS_ASSET_PATH = "/assets/payday-view-v229184.css";
const AB_UIUX_CSS_ASSET_PATH = "/assets/ab-uiux-v229136.css";
// V22.9.78(V77 N-12): 홈 스크립트·홈 셸에 실리는 quickInputDate 가 주 없이 쓴 ‘지난·저번 요일’을 오늘을 뺀 앞 요일로 읽게 바뀌어
// 두 주소를 v22976 → v22978 로 올렸다. 옛 주소의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.165 W4·W5: 홈 스크립트의 빠른 검색(보이는 제목만 찾기)·공용 입력 판정(띄어 쓴 외화 낱말 foreignCurrencyAmountIn words·대출 이자 구분 고르기
// quickLoanInterestIncome)이 바뀌어 v229160 → v229165 로 올렸다. 옛 주소의 바이트(운영 V22.9.160~164 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.166 W1: 홈 스크립트의 빠른 입력이 수입 명사로 끝나는 기록(‘알바 80000’·‘퇴직금 15000000’)을 수입으로 고르게 되어(incomeNounEndV229166 을 싣고 quickSmartInputController
// 가 부른다) v229165 → v229166 으로 올렸다. 옛 주소의 바이트(운영 V22.9.165 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.167 W1·W2·W5·W7: 빠른 입력이 ‘취소’ 로 끝나는 지출 글·‘환불’ 의 부정·대기 꼴의 구분을 고르게 하고(cancelEndAskV229167 을 싣는다), 받은 돈 이름 낱말·모델 이름 바로 뒤의 금액을
// 서버와 같이 읽게 되어 v229166 → v229167 로 올렸다. 옛 주소의 바이트(운영 V22.9.166 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.181 R4·R5: 빠른 입력이 끝까지 읽지 못한 날짜·금액(‘지난달 25만원 학원비’·‘커피 500 000원’)을 카카오와 같이 읽지 않게 되어 v229168 → v229181 로 올렸다. 옛 주소의 바이트
// (운영 V22.9.168~180 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.185: 빠른 입력이 평소 말의 날짜·금액·구분·결제수단·메모(‘어젯밤에’·‘11000요’·‘농협체크카드’)를 카카오와 같이 읽게 되어 v229181 → v229185 로 올렸다. 옛 주소의 바이트
// (V22.9.181 부터 앞 판까지의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.186: V22.9.185 의 새 읽기가 앞 판까지 맞게 읽던 말(‘치료 받은 거 30000’·‘노트북 2020쯤 산 건데 수리 50000’·‘법인카드 말고 내 카드’)을 다르게 읽던 것을 고쳐 v229185 → v229186 으로 올렸다. 옛 주소의
// 바이트(운영 V22.9.185 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.187: 옛 읽기 오류(‘페이백 만원’ 이 200만 원, ‘점심 9000원만 냄’ 의 메모 ‘점심 만’, ‘급여가 … 나옴’ 이 지출, ‘반품 배송료’ 가 수입)를 고쳐 v229186 → v229187 로 올렸다. 옛 주소의
// 바이트(운영 V22.9.186 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.188: 빠른 입력이 나라 이름·낱말·영문 코드가 붙은 돈(‘180 대만달러’·‘250 리라’·‘12 CAD’)을 외화로 보고 그 수만큼의 원화로 채우지 않게 되어 v229187 → v229188 로 올렸다. 옛 주소의
// 바이트(운영 V22.9.187 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
const MOBILE_HOME_JS_ASSET_PATH = "/assets/mobile-home-v229188.js";
const LEGACY_ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v22811.css";
// V22.9.37 감사 묶음 C: 셸 CSS(U4·U9·U14), 내비·검색·알림·목표·행 즐겨찾기·V5 번들 JS(H1·U2·U3·U5·U10·U12)가 바뀌어 주소를 올렸다.
// 옛 JS 주소의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 그대로 남아 이미 받아 간 화면이 계속 동작한다.
// V22.9.40 (C2): 셸 CSS 끝에 점진적 최신 규칙 한 블록(제목·문단 줄바꿈, 글상자 높이, 창·팝오버 등장, 스크롤 막대 자리,
// 시트 스크롤 가두기)을 더해 주소를 v22937 → v22940 으로 올렸다.
const ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v229136.css";
const ACCOUNTBOOK_EXPERIENCE_CSS = `
/* V22.9.25: scoped enhancements preserve the analysis surface and theme tokens. */
body.abV22812Shell .homeReports{container-type:inline-size;container-name:home-reports}
@container home-reports (min-width:760px){body.abV22812Shell .homeReportGrid{grid-template-columns:repeat(4,minmax(0,1fr))}}
body.abV22812Shell .homeReportTop>span,body.abV22812Shell .homeReport>small{font-weight:500}
body.abV22812Shell .homeMetrics{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}
body.abV22812Shell .homeMetrics>.homeUsage{grid-column:1/-1}
body.abV22812Shell .homeMetric{min-width:0;padding:14px!important}
body.abV22812Shell .homeMetric>b{font-variant-numeric:tabular-nums;font-size:clamp(16px,3.8vw,24px)!important;overflow-wrap:anywhere}
body.abV22812Shell .homeMetric>span{font-weight:500!important}
body.abV22812Shell .homeReportsEdit{display:inline-flex;align-items:center;min-height:44px;padding:0 8px}
body.abV22812Shell .homeInsights{margin:12px 0;border:1px solid var(--line);border-radius:16px;background:var(--card)}
body.abV22812Shell .homeInsights>summary{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:64px;padding:12px 16px;cursor:pointer;list-style:none}
body.abV22812Shell .homeInsights>summary::-webkit-details-marker{display:none}
body.abV22812Shell .homeInsights>summary:after{content:'＋';flex:none;color:var(--sub)}
body.abV22812Shell .homeInsights[open]>summary:after{content:'−'}
body.abV22812Shell .homeInsights>summary{font-size:14px;font-weight:600}
body.abV22812Shell .homeCategoryHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
body.abV22812Shell .homeCategoryLink{display:inline-flex;align-items:center;min-height:44px;font-size:12px;color:var(--ab12-accent);text-decoration:none;font-weight:600}
body.abV22812Shell .homeSpender{width:100%;min-height:44px;border:1px solid var(--line);border-radius:16px;padding:0 12px}
body.abV22812Shell .homeInsights .homeGrid{margin:0;padding:0 12px 12px}
body.abV22812Shell .txTabFilter{padding:8px 16px!important;margin:8px 0!important;box-shadow:none}
body.abV22812Shell .txFilterMore>summary{min-height:44px;display:flex;align-items:center;font-weight:600}
body.abV22812Shell .abQuickValue{padding:12px 14px;margin-top:12px;border-left:3px solid var(--accent);background:var(--card-2);border-radius:8px;display:grid;gap:4px;overflow-wrap:anywhere}
body.abV22812Shell .abQuickValue[hidden]{display:none}
body.abV22812Shell .abQuickValue>span{font-size:12px;color:var(--sub)}
body.abV22812Shell .abQuickValue>b{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
body.abV22812Shell .abQuickValue>small{font-size:14px;color:var(--text);line-height:1.5}
body.abV22812Shell .abDailyHelp{margin-top:4px;font-size:12px;color:var(--sub)}
body.abV22812Shell .abDailyHelp>summary,body.abV22812Shell .abHelpButton{display:inline-flex;align-items:center;min-height:44px;padding:0 4px;font:inherit;font-size:12px;color:var(--sub)!important;background:transparent!important;border:0;cursor:pointer}
body.abV22812Shell .abHelpPopover{position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);width:min(320px,calc(100vw - 32px));margin:0;padding:16px;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:14px;line-height:1.6;font-size:14px;box-shadow:var(--shadow)}
@supports(position-area:bottom){body.abV22812Shell .abHelpPopover{inset:auto;transform:none;position-area:bottom;position-try-fallbacks:flip-block,flip-inline;margin:8px}}
body.abTxDetailOpen{overflow:hidden}
body.abV22812Shell .abTxDetail{padding:0;width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 40px);max-width:calc(100vw - 32px);border:1px solid var(--line);border-radius:22px;background:var(--card);color:var(--text);box-shadow:var(--shadow)}
body.abV22812Shell .abTxDetail::backdrop{background:rgba(15,23,42,.48)}
body.abV22812Shell .abTxDetailHead{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 20px;border-bottom:1px solid var(--line)}
body.abV22812Shell .abTxDetailHead h2{font-size:18px;font-weight:700;margin:0}
body.abV22812Shell .abTxDetailHead button{width:44px;min-height:44px;border:0;background:var(--card-2);color:var(--text);border-radius:12px;font-size:24px;cursor:pointer}
body.abV22812Shell .abTxDetailBody{padding:20px;overflow:auto;max-height:calc(100dvh - 230px);overscroll-behavior:contain}
body.abV22812Shell .abTxOverview h3{font-size:18px;margin:0 0 16px;overflow-wrap:anywhere;font-weight:600}
body.abV22812Shell .abTxDetailAmount{display:block;font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
body.abV22812Shell .abTxOverview p{white-space:pre-line;line-height:1.7;font-size:14px;overflow-wrap:anywhere}
body.abV22812Shell .abTxDetailNote{color:var(--sub);font-size:13px!important}
body.abV22812Shell .abTxDetailFoot{display:flex;gap:8px;padding:12px 20px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:var(--card)}
body.abV22812Shell .abTxDetailFoot button{flex:1;min-height:48px;font-size:14px}
body.abV22812Shell .abTxDetail .v8-edit{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0}
body.abV22812Shell .abTxDetail .v8-edit :is(input,select){min-width:0;width:100%;min-height:48px;font-size:16px}
body.abV22812Shell .abTxDetail .v8-edit button{min-height:48px}
body.abV22812Shell .abTxDetail .abTxField{display:grid;gap:6px;min-width:0;font-size:13px;color:var(--sub)}
body.abV22812Shell .abTxDetail .v8-spender-readonly,body.abV22812Shell .abTxDetail .v8-edit-field{grid-column:1/-1}
body.abV22812Shell .abEditStatus{font-size:14px;line-height:1.6;color:var(--sub)}
body.abV22812Shell .importSelectionSummary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0;padding:16px;background:var(--card-2);border:1px solid var(--line);border-radius:14px}
body.abV22812Shell .importSelectionSummary>div{display:grid;gap:6px;min-width:0}
body.abV22812Shell .importSelectionSummary span{font-size:13px;color:var(--sub)}
body.abV22812Shell .importSelectionSummary b{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
body.abV22812Shell .importSelectionSummary>p,body.abV22812Shell .importSelectionSummary>small{grid-column:1/-1;margin:0;font-size:13px;line-height:1.6;color:var(--sub)}
body.abV22812Shell .importReviewBadge{color:var(--ab12-warn-text)!important;background:var(--ab12-warn-bg);padding:6px 8px;border-radius:6px}
body.abV22812Shell .importPick{margin:0;cursor:pointer}
body.abV22812Shell .importPickTarget{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;cursor:pointer}
body.abV22812Shell.abImportPreview .mapping span{background:var(--card-2);color:var(--text);border-color:var(--line)}
body.abV22812Shell.abImportPreview .notice{background:var(--card-2)!important;color:var(--sub)!important;border-color:var(--line)}
body.abV22812Shell.abImportPreview .soft{background:var(--card-2)!important;color:var(--text)!important;border:1px solid var(--line)}
body.abV22812Shell.abImportPreview td small{color:var(--sub)}
body.abV22812Shell.abImportPreview #myImportCommitForm .toolbar a.btn{background:var(--card-2);color:var(--text);border:1px solid var(--line)}
body.abV22812Shell .abTransactionSummary,body.abV22812Shell .abTransactionConditions,body.abV22812Shell .abTransactionTools{padding:20px;border-bottom:1px solid var(--line)}
body.abV22812Shell .abTransactionSummary>span{font-size:13px;color:var(--sub)}
body.abV22812Shell .abTransactionSummary>b{display:block;margin:8px 0;font-size:32px;font-weight:700}
body.abV22812Shell .abTransactionSummary dl>div{display:flex;justify-content:space-between;gap:12px;margin:12px 0}
body.abV22812Shell .abTransactionSummary dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
/* V22.9.81 U-30: 수입 합계가 모바일 홈 CSS 의 .income(#059669)을 받아 흰 바탕 3.77:1 이었다. 수입 토큰 --pos(라이트 #087a55 5.35:1, 다크 #6ee7b7)로 맞춘다. */
body.abV22812Shell .abTransactionSummary dd.income{color:var(--pos)}
body.abV22812Shell .abTransactionConditions h3,body.abV22812Shell .abTransactionTools h3{font-size:14px;margin:0 0 12px;font-weight:600}
body.abV22812Shell .abTransactionConditions p{white-space:pre-line;overflow-wrap:anywhere;font-size:14px;line-height:1.7;color:var(--sub);margin:0}
body.abV22812Shell .abTransactionTools nav{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
body.abV22812Shell .abTransactionTools a{display:flex;align-items:center;min-height:44px;padding:10px;font-size:13px;white-space:normal}
body.abV22812Shell .abTransactionHint{padding:0 20px;font-size:13px;line-height:1.7;color:var(--sub)}
body.abV22812Shell .abTransactionRail{overflow:auto}
@media(max-width:599px){body.abV22812Shell .abTxDetail{margin:auto 0 0;width:100%;max-width:100%;max-height:90dvh;border-radius:22px 22px 0 0;border-bottom:0}body.abV22812Shell .abTxDetail .v8-edit{grid-template-columns:minmax(0,1fr)}}
@media(max-width:599px){
body.abV22812Shell.abImportPreview #myImportCommitForm .tableWrap{overflow:visible;border:0}
body.abV22812Shell.abImportPreview #myImportCommitForm table{display:block;min-width:0;width:100%}
body.abV22812Shell.abImportPreview #myImportCommitForm thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
body.abV22812Shell.abImportPreview #myImportCommitForm tbody{display:grid;gap:12px}
body.abV22812Shell.abImportPreview #myImportCommitForm tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
body.abV22812Shell.abImportPreview #myImportCommitForm tr[hidden]{display:none}
body.abV22812Shell.abImportPreview #myImportCommitForm td{display:block;min-width:0;padding:6px;border:0;overflow-wrap:anywhere}
body.abV22812Shell.abImportPreview #myImportCommitForm td:before{content:attr(data-label);display:block;font-size:12px;color:var(--sub);margin-bottom:6px}
body.abV22812Shell.abImportPreview #myImportCommitForm td:first-child{display:flex;align-items:center;gap:8px}
body.abV22812Shell.abImportPreview #myImportCommitForm td:nth-child(5),body.abV22812Shell.abImportPreview #myImportCommitForm td:nth-child(6),body.abV22812Shell.abImportPreview #myImportCommitForm td:nth-child(7){grid-column:1/-1}
body.abV22812Shell.abImportPreview #myImportCommitForm td:nth-child(5){font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}
}
@media(prefers-reduced-motion:no-preference){body.abV22812Shell .abTxDetail[open]{animation:abTxAppear 140ms ease-out}@keyframes abTxAppear{from{opacity:0;translate:0 12px}to{opacity:1;translate:0 0}}}
`;
const ACCOUNTBOOK_THEME_JS_ASSET_PATH = "/assets/accountbook-theme-v22946.js";
// V22.9.160(웹 화면 스크립트 고침 — 즐겨찾기 기록 번호·지운 기록 링크·즐겨찾기 상태 안내·빠른 입력 되돌아가기·겹친 창 Esc·금액 가리기의 제목·검색 행 역할·
// 쓰지 않는 즐겨찾기 조회, 결제수단 낱말 메모 정리): V5 번들·검색·알림·즐겨찾기 행 자산·홈 스크립트 두 주소(공용 입력 해석이 실린다)를 v229160 으로,
// 리포트 CSS(report-v229151 → v229160 — 주간 탭 대비)·예산 미리보기 스크립트(accountbook-budget-preview-v229151 → v229160 — ‘계획 차액’)도 함께 올렸다.
// 옛 주소 여덟의 바이트(운영 V22.9.159 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.162: 홈 셸은 분류 규칙(nlu/category-rules.js abCategoryRulesJsAsset)을 인라인으로 싣는다. 음식 낱말을 더해 분류 규칙 주소(v22995 → v229162)와
// 함께 이 주소도 v229160 → v229162 로 올렸다(웹 홈 빠른 입력이 카카오와 같은 낱말로 분류한다). 옛 주소의 바이트(운영 V22.9.160·161 의 것)는
// AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.165 W1: 분류 낱말을 더해(분류 규칙 주소 v229162 → v229165) 규칙을 인라인으로 싣는 홈 셸도 v229162 → v229165 로 올렸다. 옛 주소의 바이트(운영
// V22.9.162~164 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.166 W1~W3: 분류 낱말을 더해(분류 규칙 주소 v229165 → v229166) 규칙과 공용 입력 판정을 인라인으로 싣는 홈 셸도 v229165 → v229166 으로 올렸다. 옛 주소의 바이트(운영
// V22.9.165 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.167 W1~W7: 분류 규칙(차량관리 빼는 말 ‘고정비’·끝말 ‘이사’ — 분류 규칙 주소 v229166 → v229167)과 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도
// v229166 → v229167 로 올렸다. 옛 주소의 바이트(운영 V22.9.166 의 것)는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
// V22.9.181 R4·R5: 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도 v229168 → v229181 로 올렸다. 옛 주소의 바이트(운영 V22.9.168~180 의 것)도 그대로 내려간다.
// V22.9.185: 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도 v229181 → v229185 로 올렸다. 옛 주소의 바이트(V22.9.181 부터 앞 판까지의 것)도 그대로 내려간다.
// V22.9.186: 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도 v229185 → v229186 으로 올렸다. 옛 주소의 바이트(운영 V22.9.185 의 것)도 그대로 내려간다.
// V22.9.187: 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도 v229186 → v229187 로 올렸다. 옛 주소의 바이트(운영 V22.9.186 의 것)도 그대로 내려간다.
// V22.9.188: 공용 입력 판정(홈 스크립트와 같은 바뀜)을 인라인으로 싣는 홈 셸도 v229187 → v229188 로 올렸다. 옛 주소의 바이트(운영 V22.9.187 의 것)도 그대로 내려간다.
const MOBILE_HOME_SHELL_JS_ASSET_PATH = "/assets/mobile-home-shell-v229188.js";
const ACCOUNTBOOK_STAGE4_NAV_JS_ASSET_PATH = "/assets/accountbook-nav-v22987.js";
const ACCOUNTBOOK_SEARCH_JS_ASSET_PATH = "/assets/accountbook-search-v229160.js";
const ACCOUNTBOOK_NOTIF_JS_ASSET_PATH = "/assets/accountbook-notif-v229160.js";
const ACCOUNTBOOK_GOALS_JS_ASSET_PATH = "/assets/accountbook-goals-v22993.js";
const ACCOUNTBOOK_FAVROWS_JS_ASSET_PATH = "/assets/accountbook-favrows-v229160.js";
const ACCOUNTBOOK_QUICK_INPUT_JS_ASSET_PATH = "/assets/accountbook-quick-input-v229138.js";
const ACCOUNTBOOK_V5_BUNDLE_JS_ASSET_PATH = "/assets/accountbook-v5-v229160.js";
let AB_MOBILE_HOME_CSS_CACHE = "";
let AB_MOBILE_HOME_JS_CACHE = "";
let AB_MOBILE_HOME_SHELL_JS_CACHE = "";
let AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE = "";
let AB_ACCOUNTBOOK_SEARCH_JS_CACHE = "";
let AB_ACCOUNTBOOK_NOTIF_JS_CACHE = "";
let AB_ACCOUNTBOOK_GOALS_JS_CACHE = "";
let AB_ACCOUNTBOOK_FAVROWS_JS_CACHE = "";
let AB_ACCOUNTBOOK_V5_BUNDLE_JS_CACHE = "";
let AB_ACCOUNTBOOK_THEME_JS_CACHE = "";

const ACCOUNTBOOK_V5_SEARCH_OVERLAY_HTML = `<div id="abV5Search" class="abV5SearchOverlay" hidden aria-hidden="true"><div class="abV5SearchScrim" data-abv5-search-close></div><div class="abV5SearchPanel" role="dialog" aria-modal="true" aria-labelledby="abV5SearchTitle" aria-describedby="abV5SearchHint" tabindex="-1"><h2 id="abV5SearchTitle" class="srOnly">통합 검색</h2><div class="abV5SearchBar"><span class="abV5SearchIcon" aria-hidden="true">🔍</span><input id="abV5SearchInput" type="search" autocomplete="off" placeholder="메모·분류·결제수단·금액 검색" aria-label="검색어"/><button type="button" class="abV5SearchClose" data-abv5-search-close aria-label="Esc · 검색 닫기">Esc</button></div><div id="abV5SearchResults" class="abV5SearchResults" role="list" aria-live="polite"></div><div id="abV5SearchHint" class="abV5SearchHint">전체 거래에서 찾아요 · <b>Ctrl/⌘K</b></div></div></div>`;
const ACCOUNTBOOK_V5_NOTIF_OVERLAY_HTML = `<div id="abV5Notif" class="abV5NotifOverlay" hidden aria-hidden="true"><div class="abV5NotifScrim" data-abv5-notif-close></div><div class="abV5NotifPanel" role="dialog" aria-modal="true" aria-labelledby="abV5NotifTitle" tabindex="-1"><div class="abV5NotifHead"><b id="abV5NotifTitle">알림</b><button type="button" class="abV5NotifClose" data-abv5-notif-close aria-label="Esc · 알림 닫기">Esc</button></div><div id="abV5NotifList" class="abV5NotifList" aria-live="polite"></div></div></div>`;

const ACCOUNTBOOK_SHELL_V22811_CSS = `
body.abV22811Shell{--ab11-bg:#f2f4f6;--ab11-surface:#fff;--ab11-text:#191f28;--ab11-muted:#6b7684;--ab11-line:#e9ebee;--ab11-accent:#3182f6;--ab11-action:#2563eb;--ab11-accent-soft:#e8f3ff;--ab11-radius:20px;--ab11-shadow:0 4px 16px rgba(15,23,42,.045);--abNavW:238px;background:var(--ab11-bg)!important;color:var(--ab11-text)!important;letter-spacing:-.025em}
body.abV22811Shell .homeDesktopNav{display:none}
body.abV22811Shell .appTop{background:rgba(242,244,246,.94)!important;border-bottom:1px solid var(--ab11-line)!important;box-shadow:none!important}
body.abV22811Shell .topLine h1{color:var(--ab11-text);font-size:20px!important;font-weight:900!important}
body.abV22811Shell .topActions a{background:var(--ab11-surface)!important;color:var(--ab11-muted)!important;border:1px solid var(--ab11-line)}
body.abV22811Shell .topActions a.menuLink{background:var(--ab11-text)!important;color:#fff!important;border-color:var(--ab11-text)}
body.abV22811Shell :is(input,select,textarea){border-color:var(--ab11-line)!important;border-radius:14px!important;color:var(--ab11-text)}
body.abV22811Shell :is(.homeBudget,.homeMetric,.homeCard,.homeQuick a,.panel,.stat,.v8-stat,.card,.record,.startPanel){background:var(--ab11-surface)!important;border:1px solid var(--ab11-line)!important;border-radius:var(--ab11-radius)!important;box-shadow:var(--ab11-shadow)!important}
body.abV22811Shell .homeBudget{padding:22px!important}body.abV22811Shell .homeBudget:after{display:none!important}
body.abV22811Shell :is(.homeBudgetTop span,.homeMetric span,.homeTx span,.homeBarRow span,.smartHint,.homeEmpty,.muted,.note){color:var(--ab11-muted)!important}
body.abV22811Shell .homeBudgetTop em{background:var(--ab11-accent-soft)!important;color:#1b64da!important;border:0!important;box-shadow:none!important}
body.abV22811Shell .homeBudgetAmount b{color:var(--ab11-text);font-size:36px!important;font-weight:900}
body.abV22811Shell :is(.homeProgress,.homeBar){background:#edf0f3!important}body.abV22811Shell .homeProgress i{background:var(--ab11-accent)!important}
body.abV22811Shell :is(.homeMetric b,.homeTx b,.homeCard h2,.panel h2,.card h2){color:var(--ab11-text)}
body.abV22811Shell .homeQuick a{min-height:68px;box-shadow:none!important}body.abV22811Shell .homeQuick a:hover,body.abV22811Shell .homeQuick a:active{transform:none!important;background:#f8f9fa!important;box-shadow:none!important}
body.abV22811Shell .homeIcon{background:#f2f4f6!important;box-shadow:none!important}
body.abV22811Shell .homeNotice{background:var(--ab11-text)!important;border-radius:var(--ab11-radius)!important;box-shadow:var(--ab11-shadow)!important}
body.abV22811Shell :is(.smartLine button,.form button:not(.danger),.loginCard button[type="submit"],.signupCard button[type="submit"],form[action="/my/backup-login"] button[type="submit"]){background:var(--ab11-action)!important;color:#fff!important;border-radius:14px!important}
body.abV22811Shell .smartLine input{background:#fff!important;border:1px solid var(--ab11-line)!important}body.abV22811Shell .smartLine button{min-height:48px}
body.abV22811Shell :is(.seg input:checked+span,.feedControls a.active){background:var(--ab11-accent-soft)!important;color:#1b64da!important;border:1px solid #b7d8ff!important}
body.abV22811Shell .bottom{background:rgba(255,255,255,.98)!important;border-top:1px solid var(--ab11-line)!important;box-shadow:0 -4px 16px rgba(15,23,42,.035)}
body.abV22811Shell .bottom a{color:#8b95a1!important;min-height:48px}body.abV22811Shell .bottom a.active{background:transparent!important;border:0!important;color:var(--ab11-accent)!important}
body.abV22811Shell .bottom a.tabAdd i{background:var(--ab11-accent)!important;box-shadow:0 6px 16px rgba(49,130,246,.26)}
body.abV22811Shell .abLayoutNav{background:#fff!important;border-right:1px solid var(--ab11-line)!important;box-shadow:none!important}
body.abV22811Shell .abNavLinks a.active,body.abV22811Shell .abNavMobileDrawer .abNavLinks a.active{background:var(--ab11-accent-soft)!important;color:#1b64da!important;box-shadow:none!important}
body.abV22811Shell .abNavBottom a.active{color:var(--ab11-accent)!important}body.abV22811Shell .abNavBottom a.active:before{background:var(--ab11-accent)!important}
body.abV22811Shell .appLayout{grid-template-columns:238px minmax(0,1fr)!important}
body.abV22811Shell .appMenu{background:#fff!important;border-color:var(--ab11-line)!important;box-shadow:none!important}
body.abV22811Shell .appMenu a.active{background:var(--ab11-accent-soft)!important;color:#1b64da!important}
body.abV22811Shell :is(a,button,input,select,textarea,summary):focus-visible{outline:3px solid var(--ab11-accent)!important;outline-offset:3px!important}
@media(max-width:1023px){body.abV22811Shell :is(input,select,textarea){font-size:16px!important}body.abV22811Shell :is(.topActions a,.bottom a,.homeQuick a,.chipRow button,.dateChip,.feedControls a,.abNavBottom a,.appMenu summary,.appMenu a,button,.btn){min-height:44px!important}body.abV22811Shell .appLayout{grid-template-columns:1fr!important}}
@media(min-width:1024px){
  body.abV22811Shell.abMobileAppSurface{padding-left:238px!important;padding-bottom:24px!important}
  body.abV22811Shell.abAppSurface{padding-left:238px!important}
  body.abV22811Shell.abAppSurface .abLayoutNav{width:238px!important}
  body.abV22811Shell.abAppSurface.abNavCollapsed{padding-left:var(--abNavCollapsed)!important}
  body.abV22811Shell.abAppSurface.abNavCollapsed .abLayoutNav{width:var(--abNavCollapsed)!important}
  body.abV22811Shell .homeDesktopNav{position:fixed;inset:0 auto 0 0;z-index:80;width:238px;background:#fff;border-right:1px solid var(--ab11-line);padding:22px 14px;display:flex;flex-direction:column}
  body.abV22811Shell .homeDesktopBrand{display:flex;align-items:center;gap:10px;color:var(--ab11-text);text-decoration:none;font-size:17px;font-weight:900;padding:0 10px 20px}
  body.abV22811Shell .homeDesktopBrand i{width:36px;height:36px;border-radius:13px;background:var(--ab11-accent);color:#fff;display:grid;place-items:center;font-style:normal}
  body.abV22811Shell .homeDesktopNav nav{display:flex;flex:1;flex-direction:column;gap:4px}body.abV22811Shell .homeDesktopNav nav a{display:flex;align-items:center;min-height:46px;border-radius:14px;padding:0 14px;color:var(--ab11-muted);text-decoration:none;font-size:14px;font-weight:800}
  body.abV22811Shell .homeDesktopNav nav a:hover{background:#f5f7f9;color:var(--ab11-text)}body.abV22811Shell .homeDesktopNav nav a.active{background:var(--ab11-accent-soft);color:#1b64da}
  body.abV22811Shell .homeDesktopMore{margin-top:auto!important;border-top:1px solid var(--ab11-line);padding-top:12px!important}
  body.abV22811Shell .appTop{padding:16px 22px!important}body.abV22811Shell .wrap{padding:22px!important}body.abV22811Shell .bottom{display:none!important}
}
@media(prefers-reduced-motion:reduce){body.abV22811Shell{scroll-behavior:auto!important}body.abV22811Shell *,body.abV22811Shell *:before,body.abV22811Shell *:after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;
// @build:exports-start
export {
  AB_ACCOUNTBOOK_FAVROWS_JS_CACHE, AB_ACCOUNTBOOK_GOALS_JS_CACHE, AB_ACCOUNTBOOK_NOTIF_JS_CACHE,
  AB_ACCOUNTBOOK_SEARCH_JS_CACHE, AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE, AB_ACCOUNTBOOK_THEME_JS_CACHE,
  AB_ACCOUNTBOOK_V5_BUNDLE_JS_CACHE, AB_MOBILE_HOME_CSS_CACHE, AB_MOBILE_HOME_JS_CACHE,
  AB_MOBILE_HOME_SHELL_JS_CACHE, AB_UIUX_CSS_ASSET_PATH, ACCOUNTBOOK_EXPERIENCE_CSS,
  ACCOUNTBOOK_FAVROWS_JS_ASSET_PATH, ACCOUNTBOOK_GOALS_JS_ASSET_PATH,
  ACCOUNTBOOK_NOTIF_JS_ASSET_PATH, ACCOUNTBOOK_QUICK_INPUT_JS_ASSET_PATH,
  ACCOUNTBOOK_SEARCH_JS_ASSET_PATH, ACCOUNTBOOK_SHELL_CSS_ASSET_PATH, ACCOUNTBOOK_SHELL_V22811_CSS,
  ACCOUNTBOOK_STAGE4_NAV_JS_ASSET_PATH, ACCOUNTBOOK_THEME_JS_ASSET_PATH,
  ACCOUNTBOOK_V5_BUNDLE_JS_ASSET_PATH, ACCOUNTBOOK_V5_NOTIF_OVERLAY_HTML,
  ACCOUNTBOOK_V5_SEARCH_OVERLAY_HTML, HOME_V2_CSS_ASSET_PATH, HOME_V2_JS_ASSET_PATH,
  LEDGER_KIT_CSS_ASSET_PATH, LEGACY_ACCOUNTBOOK_SHELL_CSS_ASSET_PATH, MOBILE_HOME_CSS_ASSET_PATH,
  MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH, PAYDAY_VIEW_CSS_ASSET_PATH,
  RECURRING_SCREEN_CSS_ASSET_PATH, REPORT_CSS_ASSET_PATH,
};
// @build:exports-end
