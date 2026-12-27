# 운영 설정 이름 (Cloudflare Worker `kakao-accountbook`)

V22.9.76 작성(감사 G-15). 값은 적지 않는다. 이름과 빠졌을 때의 동작만 적는다. 바꿀 때는 Cloudflare 대시보드에서 바꾸고,
바꾼 뒤에는 배포 스크립트로 새 판을 올리기 전에 다시 업로드한다(업로드 뒤 Secret 을 바꾸면 승격이 거절된다, 감사 G-4).
GitHub 배포 작업이 쓰는 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 는 이 Worker 의 설정이 아니라 저장소의 배포 환경 `production` 에 두는 비밀값이다(`docs/DEPLOY_FROM_GITHUB.md`).
운영 변수를 넣거나 빼면 `tools/deploy-from-github.mjs` 의 `EXPECTED` 도 다음 판에서 함께 고친다.

## 필수 (없으면 `/ready` 503)

| 이름 | 쓰는 곳 |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | 모든 DB 요청. 2026-11-05 19:09 부터 서울 프로젝트 `jqzmpzdqvmzkxznnylkp` 값(두 값을 한 version 에 담아 승격 — `review-artifacts/supabase-seoul-migration/30-upload-secrets-version.mjs`) |
| `ADMIN_SESSION_SECRET` | 관리자 로그인 세션 서명 |
| `USER_SESSION_SECRET` | 사용자 로그인 세션 서명. V22.9.121 부터 회원 번호(`MB-XXXX-XXXX`, 내 계정·보안·관리자 후원자 찾기)도 이 값으로 만든다 — 바꾸면 모든 로그인 세션과 함께 모든 회원 번호가 바뀐다(설정 표 기억 줄 `member_code:` 는 다시 계산해 맞지 않으면 버림) |
| `ADMIN_API_TOKEN` | 관리자 API Bearer. **`/cron/*` 도 이 Bearer 로 통과한다** |
| `MY_IMPORT_TOKEN_SECRET` | 웹 가져오기 토큰 서명 |

목록의 정본은 `src/modules/runtime/config-readiness.js` 의 `REQUIRED_RUNTIME_CONFIG` 다.

## 카카오 스킬 호출자 인증

| 이름 | 동작 |
|---|---|
| `KAKAO_SKILL_SECRET` | OpenBuilder 가 보내는 `x-api-key`(또는 `x-kakao-skill-secret`, `Bearer`) 와 비교. 없으면 인증 꺼짐 |
| `KAKAO_SKILL_AUTH_REQUIRED` | `1` 이면 Secret 이 없을 때 `/ready` 503 이고, V22.9.76 부터 `/skill` 도 403 으로 막는다 |
| `KAKAO_SKILL_AUTH_MODE` | `observe` 면 틀린 헤더도 세기만 하고 통과(헤더를 맞추는 동안의 비상용). 켠 채 두지 않는다. 현재 값은 `/ready` 의 `skill_caller_auth.mode` |

## 카카오 로그인 (웹)

`KAKAO_LOGIN_ENABLED`, `KAKAO_REST_API_KEY`, `KAKAO_REDIRECT_URI`, `KAKAO_CLIENT_SECRET`, `KAKAO_CLIENT_SECRET_REQUIRED`.
상태는 관리자 운영 진단 화면(`src/modules/admin/ops-diagnostics-pages.js`)에 보인다.
`KAKAO_INAPP_AUTO_LOGIN`(V22.9.91, 없으면 켬): 카카오톡 인앱 브라우저에서 세션 없이 /my·/app 을 열면 카카오 로그인을 화면 없이(prompt=none) 한 번 해 본다. `0` 이면 끈다. 위 로그인 설정이 준비되지 않으면 저절로 쉰다.
자동 로그인은 새 계정을 만들지 않고, 가계부나 이을 계정이 있는 웹 계정만 들인다.

`KAKAO_ACCOUNT_LINK_ENABLED`(V22.9.91, 없으면 끔): 단톡방 기록 계정과 웹 계정 잇기(/my 의 안내, /my/account-link 확인 화면, 합치기)를 켠다. `1` 이면 켠다. **운영: 2026-11-05 22:42:57 KST 부터 `1`**(사용자 지목 뒤 Aside 가 대시보드에서 추가, version 3d00c670 #334; 앱 1489689 ↔ 채널 연결 + 방 기록 probe 확인 뒤). 이로써 바인딩 34, 금지 변수 목록에서 빠짐.
꺼져 있어도 잇기 제안(`kakao_login_link_offers_v22991`)과 appUserId 진단은 남는다. 켜는 것은 설정 변경이라 사용자 승인 뒤에 한다.

`KAKAO_ROOM_VIEW_DISABLED`(V22.9.130, 선택 — 없으면 켜짐): 방 전용 보기를 끄는 스위치다. 단톡방 ‘웹 가계부 열기’ 로 온, 식별 값으로 확인된 구성원 가운데 주소 값으로 온전한 세션을 받지 못하는 사람(웹 계정에 이어진 구성원·강한 식별이 붙은 구성원)을 로그인 없이 그 방 가계부만 보기 전용으로 들이는 기능이다(`docs/codex/FOLLOWUP_FINDINGS_V22_9_130.md`). `1`·`true`·`on` 이면 방 전용 세션을 새로 주지 않고 이미 나간 것도 받지 않는다 — 그런 구성원은 예전처럼 로그인 화면을 본다. 넣으면 바인딩 32 → 33.

`KAKAO_ROOM_QUIET_LOGIN`(V22.9.129, 선택 — 없으면 꺼짐): 단톡방 ‘웹 가계부 열기’ 로 온 PC 브라우저(카카오톡 밖, 말해가계부 로그인 없음)에서 카카오 로그인을 화면 없이(prompt=none) 한 번 해 본다. `1`·`true`·`on` 이면 켠다. 그 브라우저의 카카오 계정이 그 방 가계부를 읽을 수 있는 웹 회원일 때만 들이고, 아니면 로그인 화면이다. **켜기 전에 알 것**: 가족이 같이 쓰는 PC 에 같은 방의 다른 구성원 카카오 로그인이 남아 있으면 아무도 누르지 않았는데 그 사람 계정으로 들어가고 기록이 그 사람 이름으로 남는다(`docs/codex/FOLLOWUP_FINDINGS_V22_9_129.md` E-4). 꺼 두면 로그인 화면이 나오고 로그인 뒤 그 방 가계부가 열린다. `KAKAO_INAPP_AUTO_LOGIN=0` 인 곳에서는 켜도 꺼진다.

`KAKAO_INVITE_BUTTON_DISABLED`(V22.9.176, 선택 — 없으면 켜짐): 단톡방 답의 ‘다른 방에서도 쓰기’ 단추를 끈다. 카카오 그룹 챗봇의 기본 단추(챗봇을 다른 채팅방에 초대 — `action: "invite"`)로, 둘 이상이 나누는 방의 정산 답·[상세 분석 보기] 가 함께 나가는 요약 답(그 기간에 지출을 적은 사람이 둘 이상일 때)·‘함께쓰기’ 설명서 카드 세 곳에 달린다(`src/modules/kakao/response-builders.js`). `1`·`true`·`on`·`yes`(대소문자 무시) 면 이 단추만 나가지 않고 글과 다른 단추·저장소 호출 수는 그대로다(‘함께쓰기’ 카드의 그 자리는 예전처럼 ‘초대코드’ 다). 혼자 쓰는 방의 정산 답([나도 정산])과 빌린 돈 되묻기는 이 변수와 상관없다. 운영에는 넣지 않는다(= 켜짐). 실제 방에서 눌러 본 적이 없는 단추라 둔 스위치다 — 배포 뒤 그 단추가 붙은 답이 방에 나오지 않거나 눌러도 방을 고르는 창이 뜨지 않으면 이 변수로 먼저 끈다(변수 추가 = 새 version·바인딩 33 → 34, 사용자 승인 뒤). V22.9.177 부터는 1:1 채팅의 [단톡방에 초대하기] 주소 단추 두 곳(‘함께쓰기’ 설명서 카드 뒤, 나누는 사람이 한 명이고 정산할 순지출이 남은 정산 답 뒤 — 둘 다 그 단추 하나만 단 카드로 붙고 카카오 공식 챗봇 초대하기 링크를 연다)도 이 변수로 함께 꺼진다(끄면 그 카드만 빠지고 앞의 글·카드·바로가기는 그대로다). 공개 웹 다섯 쪽의 같은 이름 단추는 이 변수와 상관없다.

`KAKAO_RANGE_SETTLE_DISABLED`(V22.9.178, 선택 — 없으면 켜짐): 카카오 기간 정산을 끈다. 켜져 있으면 글 전체가 정한 꼴인 말(‘정산 12/20~12/22’·‘12/20~12/22 정산’·‘정산 12/20~22’·‘정산 12월 20일~22일’·‘정산 12.20~12.22’)에 그 기간의 지출만 나눈 정산 답을 하고, ‘12/20~22 정산 완료’ 로 그 기간의 열린 지출만 정산 완료로 표시한다(확인 단추를 누를 때. 앞서 물은 카드의 단추 이름과 모두 겹쳐 승인 단추를 달 수 없으면 단추 없이 묻고, 물은 지 5분 안에 물음표 없는 ‘네’ 로만 승인한다 — 다른 답·5분 지난 ‘네’ 는 확인을 다시 보인다. 그 기간의 되돌리는 말 ‘12/20~22 되돌리기’ 나 달 없이 보낸 ‘정산 완료 되돌리기’ 로 7일 안에 마지막 한 일 하나만 되돌린다. 마지막 일이 다른 기간·달이면 되돌리지 않고 그 일을 알린다). 기간은 두 달 안에서 31일까지이고 시작 날이 오늘이나 그 앞이어야 한다(`src/modules/kakao/simple-commands.js`·`settle-commands-v229173.js`, 표시는 `src/modules/features/settled-marks-v229173.js` 의 시작 달 줄). `1`·`true`·`on`·`yes`(대소문자·앞뒤 공백 무시) 면 그 말에 예전처럼 달 안내만 보내고(기록으로는 읽지 않는다), 달 안내 끝의 기간 한 줄도 빠진다. 끈 뒤에는 열려 있던 기간 확인도 승인하지 않는다(닫고 달 안내를 보낸다). 이미 해 둔 기간 완료 표시는 끈 뒤에도 달 정산에서 빠진 채로 남고, 기간의 되돌리는 말과 ‘정산 완료 되돌리기’ 는 그대로 된다. 운영에는 넣지 않는다(= 켜짐). 기간 정산 답이 틀려 보이거나 그 말이 다른 답을 막으면 이 변수로 먼저 끈다(변수 추가 = 새 version·바인딩 33 → 34, 사용자 승인 뒤).

`KAKAO_FIRST_CARD_DISABLED`(V22.9.187, 선택 — 없으면 켜짐): 아직 기록이 없는 단톡방 가계부의 첫 카드를 끈다. 켜져 있으면 그런 방에서 ‘도움말 보기’·시작 말, 방이 막 준비된 답의 인사·모르는 말, 글자가 딱 ‘가계부’·‘우리집 가계부’·‘가계부 등록’·‘가계부 만들기’·‘가계부만들기’·‘새 가계부 만들기’ 인 말에 메뉴 대신 ‘방금 쓴 돈을 한 줄로 보내 보세요’ 카드([기록하기]·[예시보기]·[전체메뉴])로 답한다(`src/modules/kakao/first-minutes-v229187.js`). `1`·`true`·`on`·`yes`(대소문자·앞뒤 공백 무시) 면 그 말들에 예전 글과 단추로 답하고 그 방에 기록이 있는지 보는 읽기 한 번도 보내지 않는다. 약관 한 줄의 자리(맨 앞 말풍선)·금액을 빼고 보낸 말의 안내·메뉴 화면의 [기록하기]·첫 기록 답은 끄지 않는다. 운영에는 넣지 않는다(= 켜짐). 첫 카드가 틀린 방에 나가거나 그 말들의 다른 답을 막으면 이 변수로 먼저 끈다(변수 추가 = 새 version·바인딩 33 → 34, 사용자 승인 뒤).

`KAKAO_FX_DISABLED`(V22.9.188, 선택 — 없으면 켜짐): 카카오 외화 한 줄을 끈다. 켜져 있으면 외화 한 건을 적은 말(‘라멘 2400엔’·‘호텔 $180’ — 엔·달러·유로·위안·대만달러·홍콩달러·싱가포르달러·바트·필리핀페소·베트남동)에 저장하지 않고 원화로 바꾼 금액과 그대로 보내면 저장되는 문장을 답한다(`src/modules/kakao/fx-line-v229188.js`). 환율은 답할 때 `https://api.frankfurter.dev` 에서 하루에 한 번쯤 받아 설정 한 줄(`fx-rates:v1` — 통화별 원 값과 기준일, 이용자 정보 없음)에 두고 함께 쓴다. 보내는 것은 통화 이름과 오늘 날짜(한국)뿐이다(V22.9.190 부터 날짜를 적는다 — 적지 않으면 일부 통화가 다음 영업일 기준으로 와서 쓰지 못한다). 받지 못하면 7일 안의 값을 쓰고, 그것도 없으면 원화로 적어 달라고 답한다. `1`·`true`·`on`·`yes`(대소문자 무시) 면 끄고, 그때 외화 말의 답은 V22.9.187 과 같다(나라 이름 붙은 달러·리라 등을 저장하지 않는 판정은 끄지 않는다). 운영에는 넣지 않은 상태가 기본이다.

`KAKAO_RETURN_HINTS_DISABLED`(V22.9.123, 선택 — 없으면 켜짐): 카카오 기록 답의 재방문 장치 셋(‘이번 달 …’ 한 줄 · 오늘 첫 기록 답의 ‘지난주 요약’·‘지난달 요약’ 단추 · 첫 기록 답의 채팅방 고정 안내)을 끈다. `1`·`true`·`on`·`yes`(대소문자 무시) 면 끄고, 그때는 한 줄을 위한 읽기 둘(그 달 예산·그 달 기록)도 보내지 않아 답과 저장소 호출이 V22.9.122 와 같다. 운영에는 넣지 않았다(= 켜짐). 답이 느려지거나 숫자가 어긋나 보이면 이 변수로 먼저 끈다(변수 추가 = 새 version·바인딩 33, 사용자 승인 뒤).

단톡방 링크로 바로 열기(V22.9.105, 변수 없음·늘 켜짐): 카카오가 팀채팅방 링크 단추에 붙이는 `botUserKey`·`botGroupKey` 가 둘 다 있고(16진 32~128자, 각각 한 번) 그 사람의 원래 채팅 계정이 그 방 가계부 구성원이면 로그인 화면 없이 세션을 만들어 그 방 가계부 홈으로 보낸다(`src/modules/auth/kakao-room-open.js`). 웹 계정에 이어진 사람은 세션 없이 그 방 가계부 주소로만 보내고(V22.9.118 부터는 원래 채팅 계정이라도 강한 식별 — 카카오 로그인·로그인 이름 두 종류만 센다 — 이 붙었으면 세션을 주지 않는다: 카카오 로그인이 붙었으면 같은 길로 결과 strong_account, 다른 세션이 있으면 strong_other_session; 로그인 이름만 붙었으면 그 방 가계부 홈을 돌아갈 곳으로 한 로그인 화면으로 결과 strong_local_account), 로그인 뒤 화면이 아닌 주소는 값만 지운다(운영 이벤트 kakao_room_values_stripped, DB 없음). 시도 제한은 `accountbook_auth_attempt` 의 경로 키 `/my/room-open-admission`(IP 마다 15분 60번, 창은 `AUTH_RATE_WINDOW_SECONDS`). 결과는 설정 표 `kakao_room_open_probe_v229105:<결과>`(ok·switched·same_session·member_session·linked_account·linked_other_session·strong_account·strong_other_session·strong_local_account·session_kept·no_user·not_member·no_room_household·bad_key_shape·duplicate_values·no_user_key·no_group_key·admin_browser·crawler·rate_limited·limiter_unavailable·lookup_failed; 값은 시각·판만, isolate 마다 결과별 10분에 한 번)와 운영 이벤트 kakao_room_open 에 남는다. 끄려면 V22.9.104 version 으로 되돌린다(사용자 지목).
켜기 전 확인(DEPLOYMENT_MATRIX V22.9.91 절): 카카오 콘솔에서 웹 로그인 앱 1489689 를 그룹 챗봇에 연결하고, 운영자 자신의 갈라진 계정으로 관리자 /identity-audit 의 ‘appUserId 옴’과 잇기 제안을 본다.
TEST 앱 1508592 는 연결하지 않는다(다른 회원번호가 와 남의 웹 계정을 가리킬 수 있다). 관리자 진단 칸이 이 값의 켜짐·꺼짐을 보인다.

## 예약 작업 (cron)

- 일정(Triggers)은 저장소가 아니라 Cloudflare 대시보드에 있다. 정기 항목 자동 기록과 월간 리포트 생성이 이 일정으로 돈다.
- 수동 실행 경로 `POST /cron/recurring/apply`, `POST /cron/reports/generate` 는 `CRON_SECRET`(`x-cron-secret` 또는 `Bearer`) 이나 `ADMIN_API_TOKEN` Bearer 로 통과한다.
- 임대 시간: `CRON_RECURRING_LEASE_SECONDS`, `CRON_REPORT_LEASE_SECONDS`(기본 900초).
- 감사 기록 보존(V22.9.95): `AUDIT_RETENTION_DAYS`(기본 180, 30~3650 밖이면 180 으로 돌고 운영 이벤트 `audit_retention_days_invalid`). 매일 예약 실행의 정리 단계가 이 일수를 넘은 `accountbook_transaction_audit` 행을 오래된 것부터 500행 × 2묶음까지 지운다(더 남으면 다음 실행). 개인정보처리방침 9절의 ‘거래 변경 이력 180일’ 이 이 기본값에 기대므로 값을 바꾸면 방침 문구도 바꾼다.
- DB 호출 예산(V22.9.119): 예약 실행 한 번의 DB 호출 상한은 `CRON_DB_CALL_BUDGET`(없거나 50~900 정수 밖이면 50, 값 규칙은 아래 조정용 절).
- 예약 실행 기록(accountbook_settings 키 cron_run_log_v22978)의 실행마다 db_budget(그 실행이 쓴 DB 호출 상한 — CRON_DB_CALL_BUDGET 이 없거나 50~900 정수 밖이면 50) 칸이 있다. 11-19 변수를 넣은 다음 날 09:10 실행 기록의 db_budget 이 넣은 값인지 본다(/ops-dashboard 표에는 나오지 않는다).

## 관제

`OPS_MONITOR`(관제 Worker 서비스 연결), `OPS_MONITOR_TOKEN`(공유 Bearer), `OPS_MONITOR_PUBLIC_ORIGIN`(관제 화면 주소).
둘 중 하나라도 없으면 앱은 표본을 보내지 않고 그대로 동작한다. 관제 쪽 설정은 `monitoring/README.md`.

- 관제 wrangler.jsonc 의 `SUPABASE_PROJECT_REF` 는 관제 코드가 읽지 않는 값이다(요금제·사용량은 `SUPABASE_ORG_ID` 조직 단위). 2026-11-05 서울 전환 뒤 wrangler.jsonc 는 `jqzmpzdqvmzkxznnylkp`(V22.9.103), 대시보드 변수는 옛 ref 그대로이며 다음 관제 배포 때 맞춘다.

## 광고

`ADS_MODE` 는 정확히 `live` 일 때만 광고 코드를 넣고 그 밖에는 `review`. `ADS_SLOT_CONTENT` 는 숫자 8~12자리만 쓴다(`src/modules/public/site-config.js`).

V22.9.92: `ADS_MODE` 가 정확히 `adfit` 이면 카카오 애드핏이다. 공개 정본 문서 45쪽에만 광고 자리 하나를 두고(로그인 뒤 화면 5개는 빼고), Google 광고 코드는 싣지 않는다.
애드핏 광고 단위는 `ADFIT_UNIT_CONTENT`(애드핏이 발급한 광고단위 ID, `DAN-` 뒤 영문·숫자 6~32자)와 `ADFIT_UNIT_SIZE`(`320x50`·`320x100`·`300x250`·`250x250` 중 하나)다.
둘 중 하나라도 맞지 않으면 광고·CSP 확장·정책 문구 변경이 모두 없다. 상태는 `/ready` 의 `ads_mode`·`adfit_unit`(`ok`·`missing`, 애드핏일 때만)이다.
애드핏을 `ADS_MODE` 의 새 값으로 둔 것은 되돌리기 때문이다. V22.9.91 까지의 판은 `adfit` 을 `review` 로 읽어 광고를 싣지 않는다.
광고 코드는 요청 호스트를 보지 않는다. `CANONICAL_REDIRECT=1` 이 아니면 workers.dev·미리보기 주소에서도 같은 광고 코드가 실리므로 켜기 전에 확인한다.
켜는 순서와 확인은 DEPLOYMENT_MATRIX V22.9.92 절이다. 애드핏 신청·변수 설정은 각각 사용자 승인 뒤에 한다.

## 후원·공지·법무 (V22.9.95, 모두 선택)

**V22.9.173 부터 후원에 따로 주는 보상(배지·포인트 색·공개 명단·후원자 오픈채팅방)이 없다.** 카카오가 2026-12-16 에 알린 기준(2027-01-31 뒤 챗봇과 관련한 후원은 따로 주는 보상이 없는 단순 후원만)을 따른 것이다 — `docs/kakao-manual/03_KAKAO_CANONICAL_RULES_AND_CONFLICTS.md`. `SUPPORTER_OPENCHAT_URL`(후원자 오픈채팅)은 더 읽지 않는다.

후원 안내 `/support` 의 받는 길은 운영 변수로만 켠다(값은 사용자가 준다. Secret 이 아니라 일반 변수이고 `/health`·`/ready` 에 내보내지 않는다. 변수는 `src/modules/public/support-page.js` 한 곳에서만 읽는다):
`SUPPORT_KAKAOPAY_URL`(카카오페이 송금 링크), `SUPPORT_BANK_ACCOUNT`(계좌 한 줄, 100자 이하), `SUPPORT_TOSS_URL`(토스 송금 링크), `COMMUNITY_OPENCHAT_URL`(1:1 후원 안내방 — 누구나 들어오는 소통방 주소는 V22.9.163 부터 코드에 있다). 주소는 http(s) 만 받고 따옴표·공백·계정 정보가 든 값은 무시한다.
셋(카카오페이·계좌·토스)이 다 없을 때 `COMMUNITY_OPENCHAT_URL` 이 있으면 /support 의 ‘후원하는 방법’ 은 ‘오픈채팅방에서 운영자가 직접 안내’ 문장 + 오픈채팅 경유 링크이고(V22.9.97, 사용자 2026-11-03 결정: 운영 값 https://open.kakao.com/o/sKbnenVi), 그것도 없으면 ‘준비 중’ 한 줄이다. 관리자의 후원 확인 기록(시작일·끝나는 날·메모 — 도착 확인용, 화면에는 나타나지 않음)은 변수 없이 `/admin/supporters` 에서 적는다(설정 표 `supporter:<user_id>`).
V22.9.97 후원 지표(변수 없음, 새 SQL 없음): 송금·오픈채팅 단추는 변수 주소를 바로 싣지 않고 경유 주소 `GET /support/go/<kind>`(kakaopay·toss·openchat)로 간다 — 변수가 있으면 그 주소로 302(캐시 없음·리퍼러 없음·noindex)하며 누른 수를 세고, 변수가 없거나 http(s) 가 아니거나 모르는 종류(없앤 supporter-openchat 포함)면 404 다.
/support 화면이 실제로 보일 때 `POST /support/visit`(늘 204)로 방문을 센다. 집계는 설정 표 `accountbook_settings` 의 `support_stats:<KST 날짜>` 한 줄(`{visits, clicks:{kakaopay,toss,openchat,supporter_openchat}}` — 끝 칸은 관제가 읽는 모양이라 0 으로 남김, 대략값, 사용자 id·IP 없음, 봇 UA 제외)이고 `/internal/ops-usage` 의 `support` 칸(최근 30일 합계·후원 확인 기록 가운데 기간 안인 수)으로 관제 1.6.0 이용 현황의 ‘후원(대략, 30일)’ 줄에 보인다(관제 1.5.0 은 칸을 버린다).
후원 변수를 넣으면 그때부터 경유 주소가 302 로 살아나고, 변수 추가는 그 자체가 새 배포다(운영은 2026-11-03 13:30 부터 `COMMUNITY_OPENCHAT_URL` 이 있다. 나머지 셋을 하나 넣을 때마다 바인딩이 하나씩 는다).

공지 띠: `NOTICE_TEXT`(200자, 이스케이프)와 `NOTICE_LINK`(같은 사이트 경로 `/…` 또는 따옴표·꺾쇠 없는 https 주소만). 있으면 /app·/my·/my/*·공개 문서의 머리말 위에 띠가 붙고, 없으면 띠가 없다.
  - 방침 개정 안내(E-17, V22.9.96 재결정으로 공고일 = 시행일 2026-11-02): 개정을 알리는 띠를 켜려면 `NOTICE_TEXT` = `개인정보처리방침과 이용약관을 11월 2일에 개정해 바로 적용하고 있어요.`, `NOTICE_LINK` = `/privacy`. 변수를 더하면 Worker 바인딩이 30 → 32 가 되므로 다음 배포 대조(지시문의 바인딩 수)를 그 값으로 바꾼다. 변수 추가·삭제는 그 자체가 새 버전·배포다. 출시(11-13) 뒤 일주일쯤 지나면 두 변수를 지운다. V22.9.95 배포(11-02 18:17)에는 넣지 않았고, V22.9.96 배포 직후 사용자 지시("개정 공고 … 지금 바로")로 넣는다.
  - **운영: 2026-11-06 17:12:37 KST 사용자 요청("공지 띠 없애줘, 필요없을 것 같아")으로 두 변수를 지웠다**(version `00820703-7985-4fcd-a3be-edfbeee90712`, 바인딩 34 → 32). 지금 운영에는 띠가 없다. 띠 코드(‘×’·POST /notice/hide·쿠키 ab_notice_hide)는 남아 있어 두 변수를 다시 넣으면 다시 보인다(변수 추가 = 새 배포, 바인딩 32 → 34).

법무: 약관·개인정보처리방침의 개정일은 환경변수가 아니라 코드 상수 `POLICY_REVISION_DATE`(`src/modules/public/site-config.js`)다. 동의 기록 `consent:<user_id>` 의 version 도 이 값이다.
배포 전에 사용자가 정한 날짜로 바꾸고 하네스·manifest 를 다시 만든다.

## 주소

`PUBLIC_BASE_URL`, `CANONICAL_BASE_URL`, `CANONICAL_REDIRECT`, `APP_BASE_URL`, `SERVICE_BASE_URL`, `SUPPORT_EMAIL`·`PUBLIC_SUPPORT_EMAIL`.

## 조정용 (없으면 코드 기본값)

요청 제한 `SKILL_RATE_LIMIT`·`SKILL_RATE_WINDOW_MS`·`SKILL_IP_GUARD_LIMIT`·`TRAFFIC_GUARD_LIMIT`·`TRAFFIC_GUARD_WINDOW_MS`·`AUTH_RATE_LIMIT`·`AUTH_ACCOUNT_RATE_LIMIT`·`AUTH_ACCOUNT_GLOBAL_RATE_LIMIT`,
카카오 `KAKAO_BULK_LIMIT`·`KAKAO_RESPONSE_BUDGET_MS`·`KAKAO_RETRY_DEDUP_SECONDS`·`KAKAO_REPEAT_GUARD_SECONDS`·`DUPLICATE_GUARD_SECONDS`·`KAKAO_DEFAULT_HOUSEHOLD_ID`·`KAKAO_INVITE_BUTTON_DISABLED`·`KAKAO_RETURN_HINTS_DISABLED`·`KAKAO_RANGE_SETTLE_DISABLED`·`KAKAO_FIRST_CARD_DISABLED`·`KAKAO_FX_DISABLED`·`KAKAO_ROOM_QUIET_LOGIN`·`KAKAO_ROOM_VIEW_DISABLED`,
DB `SUPABASE_READ_ATTEMPT_MS`·`SUPABASE_WRITE_TIMEOUT_MS`·`DB_CALL_BUDGET`·`CRON_DB_CALL_BUDGET`·`AB_IDENTITY_LINKS_LOOKUP`, 가져오기 `MY_IMPORT_LIMIT`·`MY_IMPORT_MAX_BYTES`, 자산 `PAYMENT_ASSET_LEASE_SECONDS`,
NLU 기록 `NLU_*`.
`AUTH_ACCOUNT_GLOBAL_RATE_LIMIT`(V22.9.118, 선택): 관리자 로그인·로그인 이름 로그인의 IP 와 무관한 계정 전체 실패 횟수 한도. 없거나 비면 50. 0 보다 큰 숫자는 반올림해 10~50(1~9 는 10, 50 넘으면 50). `off`·`false`·`no`·`none`·`disabled`(대소문자·앞뒤 빈칸 무시)나 0 이하 숫자(`0`·`00`·`-0`·음수)는 끈다 — 횟수는 세고 운영 이벤트도 남기지만 막지 않는다. 그 밖의 글자(`on`·`true`·`50%`·`1,000` 같은 값)는 알아듣지 못한 값으로 보고 50 으로 막으며 운영 이벤트 `auth_account_limit_value_unknown`(warn, 값 원문 40자까지)을 isolate 마다 한 번 남긴다. 창은 `AUTH_RATE_WINDOW_SECONDS`(기본 900초), 로그인에 성공하면 지운다. 허용에서 막힘으로 바뀐 첫 응답에 운영 이벤트 `auth_account_limit_reached`(warn, 식별자 없음)를 한 번 남긴다(isolate 마다). 운영은 넣지 않는다(바인딩 32). 막힌 계정 푸는 법: 이 변수를 `off` 로 넣고 배포한다(그 뒤 맞는 비밀번호로 로그인하면 횟수도 지워져 다시 켜도 막히지 않음; 바인딩이 하나 늘어남, 사용자 지목). 또는 마지막 막힌 시도 뒤 창이 지나기를 기다린다(막힌 시도도 횟수를 늘리므로 누가 계속 두드리면 앞 방법만 통함). 같은 판부터 비밀번호를 대조하는 세 길(관리자 로그인·로그인 이름 로그인·비밀번호 재확인)의 IP 단위 시도 제한은 IPv6 을 /64 로 묶어 센다(IPv4 와 그 밖의 경로는 주소 그대로).
`DB_CALL_BUDGET`·`CRON_DB_CALL_BUDGET`(V22.9.119, 선택 — 요청 한 번·예약 실행 한 번의 DB 호출 상한): 없으면 50(지금 그대로)이다. Workers Paid 로 바꾼 뒤에만, 요청당 CPU 한도를 확인하고 올린다. 예약 실행의 한 실행 상한(리포트가 읽는 기록 행, 정기 규칙 쪽 수, 다시 만들기 수)도 같은 비율로 커진다. 50~900 정수만 받는다. 범위 밖이거나 정수가 아니면 50 으로 쓰고 운영 이벤트 db_call_budget_invalid(warn, 격리 공간마다 이름=값 한 번)를 남긴다. 빈 값은 없음과 같다. 50 은 지금까지의 고정값(= Workers Free 의 한 호출 하위 요청 한도)이고, Free 에서 올리면 50번째 뒤 하위 요청이 플랫폼에서 실패한다. `CRON_DB_CALL_BUDGET` 을 올리면 예약 실행의 한 실행 상한이 같은 비율(예산 ÷ 50)로 커진다: 정기 반영의 저장소 호출 몫 30·읽는 쪽 4·스냅숏 다시 만들기 2, 자동 리포트가 읽는 기록 행 2000. 실행 요약·감사 정리 몫을 떼어 두는 순서는 그대로다. 변수 하나마다 바인딩이 하나 는다. 운영은 넣지 않는다(바인딩 32) — 11-19 Workers Paid 전환 뒤 사용자 지목 때.
`AB_IDENTITY_LINKS_LOOKUP`(V22.9.175, 선택 — 없으면 꺼짐): 전역 식별 링크 표(설정 표의 `user_identity_links` 한 줄)를 저장소 함수로 물은 만큼만 읽고 바뀐 별칭만 쓴다. `rpc`(대소문자·앞뒤 빈칸 무시) 하나만 받고 다른 값은 꺼짐이다. **넣기 전에** `migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql` 을 승인받아 적용하고 그 파일 맨 아래 확인을 마친다. 넣으면 바인딩 32 → 33. 켠 때의 동작은 여섯 가지다: ① 보통 때 — 표 전체 읽기·쓰기 하나가 함수 호출 하나로 바뀐다(호출 수 같음). 별칭을 이으려는데 요청의 남은 호출(`DB_CALL_BUDGET`)이 6회가 안 되면 그 잇기만 처음부터 표 전체로 읽고 쓴다(이것도 호출 수 같음). ② 저장소가 읽기 함수를 거절하거나(함수 없음·권한·저장소 안 오류 등 응답이 온 실패) 답의 모양이 다를 때(사용자 번호가 없는 값도 그렇다) — 그 자리에서 표 전체를 읽어 이어 가고(그 요청의 호출 하나 더), 그 isolate 는 10분 동안 함수를 부르지 않는다. ③ 쓰기 함수를 거절할 때(응답이 온 4xx) — 표 전체를 다시 읽어 같은 확인을 하고 예전처럼 저장한다(호출 둘 더, 10분 쉼도 같다). 호출 한도에 닿는 1:1 첫 말에서는 답 뒤의 정리 하나가 다음 말로 미뤄질 수 있다. ④ 응답이 없거나 쓰기의 결과를 모를 때 — 표 전체로 숨기지 않고 앞 판의 읽기·쓰기가 실패했을 때와 같은 오류다(다시 쓰지 않는다). 시한·연결, 쓰기의 5xx·408(설정 줄을 2초 넘게 기다려 멈춘 쓰기도 5xx 로 온다 — 함수의 `lock_timeout`)이 그렇고 이때는 쉬지 않는다. 바꾼 별칭 수를 답하지 않은 200 도 같은 오류지만 10분 쉰다. ⑤ 저장하려는 사이 같은 별칭이 바뀌었거나 전역 식별 잠금을 잃었을 때 — 아무것도 바꾸지 않고 이번 잇기를 그만둔다(표를 바꾸는 곳은 모두 같은 잠금을 잡으므로 보통은 생기지 않고, 다시 시도하지 않는다). ⑥ ④·⑤ 로 별칭을 잇지 못하면(호출 한도에 닿는 첫 말에서 ②가 겹친 때도 그럴 수 있다) — 답 뒤에 잇는 보통 길은 기록이 그대로 저장되고 다음 말이 다시 잇는다. 그 사이 같은 카카오로 웹에 처음 로그인하면 계정이 따로 생길 수 있다(앞 판에서 별칭 저장이 실패했을 때와 같다). 답 앞에서 잇는 길(웹에서 먼저 가입한 사람의 첫 말)은 아무것도 저장하지 않고 한 번 더 보내 달라고 답한다. 그래서 SQL 보다 변수를 먼저 넣어도 답과 저장은 같지만 isolate 마다 10분에 한 번씩 거절된 호출이 하나 더 생긴다. 10분 쉬는 때에는 운영 이벤트 `identity_links_rpc_unavailable`(warn, 별칭은 적지 않음)을, 별칭 저장이 실패한 때에는 `identity_alias_persistence_failed` 를 남기는데, 이 이벤트들은 그 isolate 의 메모리에만 남는다(관리자 운영 화면은 답한 isolate 의 것만 보인다). 그래서 켠 뒤에는 저장소의 요청 기록에서 두 함수의 호출이 200 으로 답하고 `key=eq.user_identity_links` 읽기가 이어지지 않는지로 확인한다(계정 통합과 다른 카카오 로그인 확인은 예전처럼 표 전체를 읽는다). 끄기 = 변수를 지운다(다음 요청부터 예전 방식, 저장된 값은 그대로 쓴다).
전체 목록은 `grep -rhoE "env[.?]+[A-Z][A-Z0-9_]+" src/modules | sort -u` 로 본다.
