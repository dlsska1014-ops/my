## V22.9.175 식별 링크 함수 둘(검토용, 운영자 승인 뒤 적용)

- **운영 적용(2026-12-17 21:10:40 KST)**: 운영자 승인 뒤 서울 프로젝트의 SQL 편집기에서 적용 파일의 실행 금지 한 줄만 뺀 글을 실행했다(‘Success. No rows returned’). 맨 아래 확인 쿼리 = 한 행, functions 2, 나머지 여섯 칸 true. 운영 변수 `AB_IDENTITY_LINKS_LOOKUP=rpc` 는 같은 날 22:49:43 에 넣었다. 되돌리기 SQL 은 변수를 지운 뒤에만, 따로 승인받아 쓴다.

새 검토용 SQL `migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql` 은 함수 둘만 새로 만든다(둘 다 SECURITY INVOKER·search_path 고정, 실행 권한은 service_role 만). 표·행·RLS·인덱스·다른 함수는 바꾸지 않고, 식별 링크를 저장하는 자리와 꼴(설정 표의 `user_identity_links` 한 줄, JSON)도 그대로다.
- `public.accountbook_identity_links_lookup_v229175(p_keys text[], p_user_id text, p_prefix text)`(STABLE, 읽기만): 별칭들(50개까지)·한 사용자에게 이어진 별칭·로그인 이름 별칭(`local_web:`) 가운데 하나로 물으면 맞는 것만 `{"links": {별칭: 값}}` 으로 준다. 값이 JSON 객체가 아니면 오류다(빈 값으로 답하지 않는다).
- `public.accountbook_identity_links_change_v229175(p_set jsonb, p_expected jsonb, p_lock_owner text)`(VOLATILE): 앱이 잡은 전역 식별 잠금이 아직 그 요청의 것이고 시한이 남았는지 보고(다 바꿀 때까지 그 잠금 줄을 잡아 둔다 — FOR SHARE), 설정 줄을 잠근 뒤(FOR UPDATE) 별칭마다 지금 사용자가 앱이 읽은 때와 같은지 본 다음 준 별칭만 바꾼다. 잠금을 잃었으면 `identity_links_lock_lost`, 하나라도 다르면 `identity_links_changed` 로 멈추고 아무것도 바꾸지 않는다(앱은 이번 잇기를 그만두고 다음 말이 새로 판단한다). 줄을 기다리는 시간은 2초까지다(`SET lock_timeout` — 넘으면 55P03 으로 멈추고 바꾼 것이 없다). 지우는 길은 없다. 답은 `{"changed": 바꾼 별칭 수}` 다.
- 까닭: 앱은 별칭 하나를 보거나 바꾸려 해도 이 줄 전체를 받고 다시 보냈다. 사용자가 늘수록 이 줄이 저장소 전송량의 대부분이 된다.
- 사전 확인: 쓰는 칸 다섯의 형, 같은 이름의 함수가 없음, 지금 값이 JSON 객체이고 별칭마다 사용자 번호(비어 있지 않은 글)가 있음 — 앱은 사용자 번호가 없는 값이 든 답을 받지 않는다. 하나라도 아니면 아무것도 만들지 않고 멈춘다. 다시 적용하려면 되돌리기 파일로 함수를 먼저 지운다.
- 앱은 운영 변수 `AB_IDENTITY_LINKS_LOOKUP=rpc` 가 있을 때만 이 함수들을 부른다(`docs/OPERATIONS_CONFIG.md`). 없으면 앞 판과 같은 요청이다. 별칭은 요청 본문에 적는다(주소는 저장소의 요청 기록에 남는다). 순서: Worker V22.9.175 배포 → SQL 검토·승인·적용 → 파일 맨 아래 읽기 전용 확인 한 행 → 변수 넣기. SQL 과 변수는 저마다 따로 승인받는다.
- 되돌리기는 변수를 지우는 것으로 충분하다(바로 앞 방식). 함수까지 지우는 파일은 `migrations/V22_9_175_IDENTITY_LINKS_RPC_ROLLBACK_REVIEW_ONLY.sql`(함수만 지움). 두 파일 모두 맨 앞 `RAISE EXCEPTION` 가드로 멈춘다.
- 적용 SQL 은 PGlite(WASM Postgres)에서 그대로 돌려 확인했다: 가드·사전 확인·권한·세 가지 묻기·거절·그 사이 바뀜·잠금 잃음·기다리는 시간의 상한·깨진 값·맨 아래 확인(틀린 답이면 참이 아님)·되돌리기, 그리고 앱 검사가 쓰는 모형과 3,000번 견줌(다른 답 0). PGlite 는 연결이 하나라 두 세션이 겨루는 장면과 실제 PostgREST 호출은 시험하지 못했다. 앱 검사는 시험한 SQL(주석을 뺀 글)의 해시를 붙들어, SQL 이 바뀌면 이 시험을 다시 돌리게 한다.
- 이 함수들은 `/ready` 필수 목록에 넣지 않았다(없어도 앱이 예전 방식으로 돈다).

## V22.9.148 SQL 판단

- 이 판의 앱은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스를 바꾸지 않는다). 관제의 새 이름(NO_MATCH·NO_AMOUNT·GREETING·FIRST_CONTACT)은 기존 표 `nlu_intent_metrics_hourly` 의 intent 칸에 그대로 들어간다(그 표의 제약은 result 네 값뿐이고 intent 는 글자 칸이다 — 2026-11-19 덤프). 웹 정산 소수 몫 고침(V147:G-2)은 계산만 바꾼다(저장된 정산 이력은 그대로).
- **운영 DB 권한 정리 적용(2026-11-27 11:49:52 KST, 앱 배포와 별개)**: Aside 가 Supabase 를 읽기만 해서 본 Security Advisor 경고 6건(통계 함수 둘이 anon·authenticated·PUBLIC 에 열림, 수정 시각 트리거 함수 둘의 search_path 없음)을 Claude 가 2026-11-19 덤프·코드와 대조했고, 사용자가 Claude 의 물음 창에서 ‘권한만 지금 적용’ 을 골랐다. Aside 가 Supabase 서울 프로젝트 SQL 편집기 새 쿼리 탭에서 `migrations/V22_9_148_DB_ADVISOR_GRANTS_REVIEW_ONLY.sql` 의 문(맨 위 가드 줄을 뺀 것과 같은 문 — 편집기 내용의 sha256 을 승인한 파일과 대조)을 실행했다 — ‘Success’. 적용 뒤 카탈로그: `record_nlu_metric`·`record_nlu_failure_sample` = service_role 만 실행(anon·authenticated·PUBLIC 회수), `set_updated_at`·`set_accountbook_settings_updated_at` = `search_path = ''`. Security Advisor 경고 6 → 0, 앱 /health·/ready 200. 커밋 전에 임시 표(이 트랜잭션에서만 있고 커밋 때 사라짐)로 두 트리거 함수를 실제로 돌려 봤고, Supabase 의 RLS 확인 창에는 SQL 을 바꾸지 않는 ‘Run without RLS’ 를 골랐다. 오프라인 시험: 덤프 스키마를 넣은 PGlite(PostgreSQL 17.5)에서 적용·되돌리기·다시 적용, 저장소 기록 파일의 가드·같은 결과 확인.
- 기록 파일의 모양(2026-11-27, 병합 뒤 Codex 검토): 실행되는 문은 맨 위의 `begin`·조건 없는 가드(RAISE EXCEPTION)·`rollback` 셋뿐이고, 적용한 문은 그 아래에 글자 그대로 주석으로 둔다(줄마다 앞의 ‘-- ’ 만 더함). 처음 모양은 가드 아래에 적용문이 실행되는 채로 있어, 문마다 저장점을 두고 오류 난 문만 되돌린 뒤 이어 가는 클라이언트(psql 의 ON_ERROR_ROLLBACK 등)에서는 가드만 실패하고 권한 문과 commit 이 실행될 수 있었다. 운영 DB 에는 다시 돌리지 않는다. 새 검사(validate-v229148-first-record)는 이 파일에 CR·블록 주석이 없고, 빈 줄과 ‘--’ 줄을 뺀 나머지가 그 세 줄과 글자 그대로 같은지 본다(2차 검토 V148:C-20 — PostgreSQL 은 CR 에서도 ‘--’ 주석을 끝내므로 범용 토크나이저 대신 정해 둔 모양을 본다).
- 적용하지 않은 것: 기본 키와 같은 열의 유니크 인덱스 넷(`accountbook_settings_key_unique_v2268`, `household_members_household_user_uidx`·`_unique_v2241`·`_unique_v2268` — Performance Advisor 경고 2건, 성능만). 사용자가 지목한 뒤에 따로 낸다. 되돌리기는 실행할 수 있는 문을 저장소에 적지 않는다(사용자 지목 뒤에만 그때 만든다).

## V22.9.147 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 계산기는 브라우저 안에서만 계산하고 서버로 아무것도 보내지 않는다.

## V22.9.146 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 사진은 메모리 픽스처로 만들며 운영 DB 를 읽지 않는다. 처리방침의 집계 통계 공개는 2027-01-04 시행이고, 그때도 집계 읽기는 운영자가 지목한 읽기로 한다.

## V22.9.145 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 공개 쪽 하나와 링크만 바뀐다. 문장 사전의 값은 검사가 메모리 픽스처로 만들며 운영 DB 를 읽지 않는다.

## V22.9.144 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 카카오 예산 명령의 달 읽기와 처리 순서만 바뀐다. 예산은 예전과 같은 표·칸(달·분류·금액)에 저장된다.

## V22.9.143 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 공개 화면 하나·RSS 하나·문서 제목만 바뀐다.

## V22.9.142 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 공개 글과 응답 머리(CSP)만 바뀐다.

## V22.9.141 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 카카오 수정 창의 조건부 수정은 기존 거래 수정 요청에 updated_at 같음 조건만 더한다(열과 트리거는 이미 있다).

## V22.9.140 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 공개 글·계산표·첫 화면·로그인 뒤 두 화면의 글만 바뀐다.

## V22.9.139 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 공개 콘텐츠·본문 계산표·차트·`/demo` 예시 표와 웹 화면의 공개 가이드 링크만 바뀐다 — DB 조회를 더하지 않는다.

## V22.9.138 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 빠른 입력 시트의 짜임·날짜 글, 방 전용 보기의 알림 링크 표시(알림 API 가 이미 읽은 값으로 판정 — DB 를 더 읽지 않는다), 첫 안내만 바뀐다.

## V22.9.137 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 홈과 거래내역 탭의 짜임, 홈 구성의 기본값(저장 값이 없을 때의 해석)만 바뀐다 — DB 를 더 읽거나 쓰지 않는다(/app 데이터 요청 9회 그대로).

## V22.9.136 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 화면의 스타일과 방 전용 보기 화면의 링크 표시만 바뀐다 — DB 를 더 읽거나 쓰지 않는다.

## V22.9.135 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 저장하는 값의 모양도 그대로다. 구성원의 삭제는 예전처럼 조건부 삭제 함수(accountbook_delete_transaction_if_v22988 — 읽은 일곱 칸이 그대로일 때만)로, 수정은 조건부 저장(V22.9.94·104)으로 한다 — 조건의 지출자 값만 ‘나’ 에서 ‘읽은 지출자’ 로 바뀐다. ‘방금’ 이 새로 읽는 감사 기록(accountbook_transaction_audit)은 웹 되돌리기가 이미 읽는 표이고 색인(household_id, created_at desc)이 있다.

## V22.9.134 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 저장하는 값도 바뀌지 않는다 — 카카오 답의 글과 공개 /demo 의 예시 글만 바뀐다. 번호를 찾지 못한 답이 쓰는 ‘그날 다른 사람의 기록 수’ 는 예전부터 하던 그날 기록 읽기 한 번에서 센다(조회를 더하지 않는다).

## V22.9.133 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 설정 표에 이어 하기 표식 줄 `kakao_room_restart_v229133:<방 지문>` 이 방마다 잠깐 생긴다(값은 이번 시도의 가계부 번호·누른 사람·시각 — 연결을 마치면 지운다, 값의 내용일 뿐 표의 모양은 그대로다). 앞 판은 그 줄을 읽지 않는다. 새로 시작으로 만든 가계부·구성원·방 연결 줄은 예전부터 있던 모양 그대로다.

## V22.9.132 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 설정 표에 결과 기록 줄 `entry_progress_probe_v229132:<결과>_<기기>` 가 스물넷까지 생길 수 있다(값은 시각·판·횟수뿐 — 값의 내용일 뿐 표의 모양은 그대로다). 앞 판은 그 줄을 읽지 않는다. 삭제·해제된 방의 안내는 글만 바뀐다(방 표식·연결 줄의 모양과 쓰는 때는 그대로다).

## V22.9.131 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 설정 표의 즐겨찾기 줄은 64자보다 긴 표식을 담을 수 있고(값 안의 글), 자동 리포트 커서 줄(`cron_report_cursor_v22930`)의 범위에 `tries` 칸이, 예약 실행 기록 줄(`cron_run_log_v22978`)의 리포트 칸에 `retry_queued`·`gave_up` 이 붙을 수 있다 — 모두 값의 내용일 뿐이다.

## V22.9.130 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 설정 표에는 진단 기록 줄(`kakao_room_open_probe_v229105:<새 결과 이름>` — 시각·판만)이 예전 진단 기록과 같은 방식으로 새로 생긴다.

## V22.9.129 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 설정 표에는 진단 기록 줄(`kakao_room_open_probe_v229105:entry_<결과>` — 시각·판만)이 예전 진단 기록과 같은 방식으로 새로 생긴다.

## V22.9.128 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다.

## V22.9.127 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다.

## V22.9.126 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다(카카오 수정 창 정리·저장 표식은 있던 설정 줄을 그대로 쓴다).
- 점검에서 본 DB 쪽 항목(DB 함수 둘의 anon 실행 권한 회수, 역할이 빈 참여자 행 확인 — F-39)은 사용자 지목 뒤 따로 한다.

## V22.9.125 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다. 화면의 스타일(글자 크기·굵기·여백·모서리)과 설정 표·꼬리말 마크업만 바뀐다.

## V22.9.124 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다. 화면의 스타일과 표·폼 마크업만 바뀐다.

## V22.9.123 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 새 설정 줄도 없다. 한 줄 피드백은 기존 표(`accountbook_budgets`·`transactions`)를 읽기만 한다.

## V22.9.122 SQL 판단

- 이 판은 SQL 이 없다(스키마·RPC·RLS·권한·인덱스 변경 없음). 방 참여 시도 표식 `kakao_group_member_attempt_v22943:*` 의 값에 시각 `at` 이 더해진다(기존 `accountbook_settings` 줄, 앱이 씀. `at` 없는 옛 줄은 오래된 것으로 본다).

## V22.9.121 SQL 판단

- 이 판은 SQL 이 없다. 앱은 스키마·RPC·RLS·권한·인덱스를 바꾸지 않는다. 새 설정 줄 `member_code:<MB-XXXX-XXXX>`(값 { user_id }, 회원 번호 기억)는 기존 `accountbook_settings` 표에 앱이 쓴다. 계정 합치기 뒤 `supporter:`·`consent:` 줄 옮기기도 같은 표의 앱 쓰기다.
- **V22.9.119 검토용 SQL 운영 적용(2026-11-13 09:12:23 KST)**: 사용자가 Claude 의 질문에 ‘지금 적용’ 을 골라, Aside(세션 lN6YBfZF9hfKNe4p)가 Supabase 서울 프로젝트(`jqzmpzdqvmzkxznnylkp`) SQL 편집기 새 쿼리 탭에서 `migrations/V22_9_119_DROP_KAKAO_REQUEST_UNIQUE_REVIEW_ONLY.sql` 의 삭제 문 하나(가드 `RAISE EXCEPTION` 줄을 뺀 것)를 실행했다. 적용 전 확인: 인덱스 `transactions_kakao_request_unique_idx` 정의 = 파일 주석의 기대값. 결과 ‘Success. No rows returned’(09:12:28). 적용 뒤 확인: 그 인덱스 0개, 남은 유니크 인덱스 = `transactions_pkey`·`transactions_receipt_fingerprint_unique_v2268`·`transactions_recurring_cloud_unique_idx`·`transactions_recurring_identity_unique_v2268`. 앱·변수 변화 없음(운영 V22.9.120). 이제 같은 날 같은 문장을 121초 넘게 띄워 다시 보내면 둘째 기록도 저장된다(120초 안 재전송은 ‘중복 저장 안 함’ 그대로; 사람 확인은 사용자). 파일은 그대로 둔다 — `validate-ops-hardening-v229119` 가 첫 줄 ‘실행 금지’·가드 순서를 고정하고, 다시 만드는 문은 파일 주석에 있다(사용자 지목 없이 실행하지 않음).

## V22.9.119 SQL 판단

- 앱은 운영 DB 를 바꾸지 않는다(스키마·RPC·RLS·권한·인덱스 변경과 운영 DB 쓰기 없음). 검토용 SQL `migrations/V22_9_119_DROP_KAKAO_REQUEST_UNIQUE_REVIEW_ONLY.sql` 을 더했다(실행 금지, BEGIN 뒤 `RAISE EXCEPTION` 가드). 운영에만 있는 `transactions_kakao_request_unique_idx`(같은 날 같은 문장의 둘째 카카오 기록을 23505 로 거절)를 지운다. 적용은 V22.9.119 배포 뒤 사용자가 그 일을 직접 지목했을 때만 한다. 확인 질의와 되돌리기 CREATE 문(2026-11-10 운영 schema.sql 정의)은 파일 주석에 있다.
- 인덱스가 남아 있는 동안: 같은 날 같은 문장의 둘째 카카오 기록은 저장되지 않고, 답이 그렇게 말한다(‘이번 내용은 저장하지 않았어요.’ + 같은 문장 기록이 이미 있다는 줄 + ‘같은 지출이 한 번 더 있었다면 문장 끝에 낱말을 하나 덧붙여 다시 보내 주세요. 예: ‘버스 1500 두 번째’’ — 예시대로 보내면 저장된다). 인덱스를 지운 뒤: 같은 문장을 121초 뒤 다시 보내면 둘째 기록이 저장된다(120초 안 재전송은 ‘중복 저장 안 함’ 그대로).

## V22.9.109 SQL 판단

- 카드 사용액 매칭·상단 검색 낱말 규칙·메뉴 문구만 변경한다. SQL·스키마·권한·RPC·인덱스 변경 및 운영 DB 쓰기를 수행하지 않았다.

## V22.9.108 SQL 판단

- 광고 허용 목록·FAQ·방침 문구만 변경한다. SQL·스키마·권한·RPC·인덱스 변경 및 운영 DB 쓰기를 수행하지 않았다.

## V22.9.107 SQL 판단

- 광고 게이트·공개 글 절 순서·계산표 자산·FAQ 문구만 변경한다. SQL·스키마·권한·RPC·인덱스 변경 및 운영 DB 쓰기를 수행하지 않았다.

## V22.9.106 SQL 판단

- 공개 콘텐츠·독립 계산표·광고 게이트만 변경한다. SQL·스키마·권한·RPC·인덱스 변경 및 운영 DB 쓰기를 수행하지 않았다.
- 계산표는 요청 시 DB를 조회하지 않고 입력값도 서버에 전송하지 않는다. 기존 가계부 저장 구조를 바꾸지 않는다.

## V22.9.101 SQL 판단

- SQL·표·RPC·RLS·인덱스 변경과 실행이 없다. 기존 `accountbook_user_identities.user_id → users.id` 외래키로 잠금 안 사용자·legacy·강한 식별을 함께 조회한다. 포함 조회 거절은 기존 분리 조회로 돌아가며 실제 dispatch에서 cleanup 예산을 보호한다.
- 별칭과 제안의 전역/설정 잠금을 유지했다. 별칭별 행(`identity_alias:<alias>`)으로 전역 잠금을 없애는 K-3는 후속 검토 후보이며 이번에는 구현하지 않았다.

## V22.9.100 SQL 판단

- SQL·스키마·RPC 계약 변경과 실행이 없다. K-1은 기존 조회·메시지 잠금·표식 CAS를 재배치한다. 저장 RPC 통합 K-2는 별도 SQL 승인과 운영 검증이 필요한 후속 작업이다.

## V22.9.88 실행 취소 조건부 삭제 함수(검토용, 운영자 승인 뒤 적용)

새 검토용 SQL `migrations/V22_9_88_UNDO_DELETE_IF_UNCHANGED_APPLY_REVIEW_ONLY.sql` 은 함수 `public.accountbook_delete_transaction_if_v22988(uuid, uuid, uuid, text, jsonb)`
하나만 만든다(VOLATILE·SECURITY INVOKER·search_path 고정, 실행 권한은 service_role 만). 표·행·RLS·인덱스·다른 함수는 바꾸지 않는다.
- 저장 알림 ‘실행 취소’(`POST /my/undo`)가 부른다. 행을 잠근(FOR UPDATE) 뒤 앱이 읽은 일곱 칸과 견주고, 같을 때만 v227 과 같은 감사 기록(action delete)을 남기고 지운다.
  다르면 `{"deleted":false,"changed":true}` 를 돌려주고 지우지 않는다.
- 적용 전에는 앱이 PGRST202 를 받고 예전처럼 v227 로 지운다. 순서: Worker V22.9.88 배포 → SQL 검토·승인·적용 → 읽기 전용 확인 두 개(함수 모양·권한).
- 되돌리기는 `migrations/V22_9_88_UNDO_DELETE_IF_UNCHANGED_ROLLBACK_REVIEW_ONLY.sql`(함수만 지움). 두 파일 모두 맨 앞 `RAISE EXCEPTION` 가드로 멈춘다.
- 적용 SQL 은 PGlite(WASM Postgres)에서 그대로 돌려 확인했다(54개, `review-artifacts/v22988-codex-findings-2026-10-29/sql/`).
  가드·권한·칸마다 바뀜·빈 값과 NULL·금액 수 비교·없는 기록·되돌리기를 본다. 두 세션이 겨루는 잠금 자체는 PGlite(연결 하나)로 시험하지 못했다.
- 예약 실행 상태 값의 판 번호(Y-6)는 기존 `accountbook_settings` 행의 값 글자만 바꾼다(스키마 변경 없음).

## V22.9.82 이용 현황 집계 함수(검토용, 운영자 승인 뒤 적용)

새 검토용 SQL `migrations/V22_9_82_USAGE_SUMMARY_APPLY_REVIEW_ONLY.sql` 은 읽기 전용 함수 `public.accountbook_usage_summary_v22982(timestamptz, integer)`
하나만 만든다(STABLE·SECURITY INVOKER·search_path/timezone 고정, 실행 권한은 service_role 만). 표·행·RLS·인덱스는 바꾸지 않는다.
- 관제 1.4.0 이 앱 `/internal/ops-usage` 를 거쳐 한 시간에 한 번 부른다. 답은 합계 숫자뿐이다(사용자·가계부 id·이름·금액·메모 없음).
- 적용 전에는 앱이 `rpc_missing` 으로 답하고 관제는 '집계 함수 적용 전'만 보인다. 순서: Worker V22.9.82 배포 → SQL 검토·승인·적용 → 읽기 전용 확인.
- 되돌리기는 `migrations/V22_9_82_USAGE_SUMMARY_ROLLBACK_REVIEW_ONLY.sql`(함수만 지움). 두 파일 모두 맨 앞 `RAISE EXCEPTION` 가드로 멈춘다.
- 적용 SQL 은 PGlite(WASM Postgres)에서 그대로 돌려 확인했다(가드·권한·한국 시간 월 경계·재사용률·되돌리기 40개, `review-artifacts/v82-usage-metrics-2026-10-27/sql/`).
- 관제 D1 스키마 변경 없음(월별 값은 기존 samples 표의 source 'usage' 줄).

## V22.9.81 운영 DB 변경 없음(환불 연결 검토용 SQL 에 주석·읽기 전용 조회)

운영 스키마·RPC·RLS·권한 변경 없음. 관제 D1 스키마 변경 없음(왕복 상태는 기존 settings 표의 'roundtrip' 한 줄).
- 아직 적용 전인 검토용 SQL `migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql` 에는 설명 주석과, COMMIT 뒤에 주석으로 둔 읽기 전용 조회(정산 이력이 30건 이상인 가계부 목록)만 더했다. 되돌리기 SQL·`migrations/README.md` 는 주석만 바꿨다.
- 잠금 판정 논리는 그대로다. U-27 의 ‘완료 달 표식’은 앱이 같은 settlement_history 배열 맨 앞에 쓰고, 두 RPC 는 이미 그 배열에서 month 가 맞는 항목을 잠금으로 본다.
- 적용 때 되살리기(backfill)는 없다. V22.9.81 전에 잘려 나간 달은 되찾지 못한다.

## V22.9.80 운영 DB 변경 없음(환불 연결 검토용 SQL 에 5절)

운영 스키마·RPC·RLS·권한 변경 없음. 아직 적용 전인 검토용 SQL `migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql` 에 5) 절을 더했다(실행 금지, 맨 앞 `RAISE EXCEPTION` 가드 그대로): 가계부를 지우면 `accountbook_settings` 의 `refund_review_kept:<가계부 id>` 줄을 지우는 트리거 `refund_review_kept_cleanup_v22980`(`households` AFTER DELETE, 함수 `accountbook_refund_review_kept_cleanup_v22980`, SECURITY DEFINER·고정 search_path·실행 권한 없음, T-11). 되돌리기 파일이 트리거와 함수를 지운다. 적용된 V22.9.61 수명 SQL 은 그대로다(해시 e1ed86ea… 를 검사가 확인). 1~4 절을 이미 적용했다면 5) 절만 따로 검토·적용한다. 플래그를 켠 화면의 차감 읽기는 외래키 이름 `accountbook_refund_links_refund_fkey`·`accountbook_refund_links_expense_fkey` 로 거래를 붙여 읽으므로 운영 외래키 이름이 SQL 과 같아야 한다(`/ready` 가 같은 조회로 확인).

## V22.9.79 운영 DB 변경 없음(환불 연결 SQL 은 검토용)

운영 스키마·RPC·RLS·권한 변경 없음. 환불 연결용 검토 SQL 두 개를 더했다(실행 금지, 맨 앞 `RAISE EXCEPTION` 가드): `migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql`(표 `accountbook_refund_links`, RPC `accountbook_link_refund_v22979`·`accountbook_unlink_refund_v22979`, 트리거 `refund_link_guard_v22979`)과 `migrations/V22_9_79_REFUND_LINKS_ROLLBACK_REVIEW_ONLY.sql`(연결이 남아 있으면 멈춤). 적용은 그때 운영자 승인 뒤, 플래그 `REFUND_LINKS_ENABLED` 를 켜기 전에만. 예약 상태 키 `cron_recurring_state_v22976` 에 선택 칸 `scan_after[].started` 와 주간 다시 만들기 항목이 생길 수 있다(같은 accountbook_settings 행).

## V22.9.78 DB 변경 없음

스키마·RPC·RLS·권한 변경 없음. 새 설정 키 `cron_run_log_v22978`(예약 실행 요약 최근 14번, 기존 설정 저장과 같은 accountbook_settings 행)과 상태 키 `cron_recurring_state_v22976` 의 선택 칸 `scan_after`(이어 읽을 자리, 다 읽으면 사라짐)가 생길 수 있다. `migrations/RPC_DEFINITIONS_PROD_2026_10_23.sql` 은 운영 함수 3개 정의의 읽기 전용 사본이다(실행 금지). 환불 연결 변경안(`docs/codex/PROPOSAL_REFUND_LINKS_V22_9_78.md`)의 표·트리거·RPC 는 검토용 초안이고 적용하지 않았다.

## V22.9.77 DB 변경 없음

스키마·RPC·RLS·권한 변경 없음. 카카오 수정의 구분 바꾸기는 기존 `accountbook_update_transaction_v227` 이 받는 `type`(income·expense)을 쓴다. 예약 상태 키 `cron_recurring_state_v22976` 에는 다시 만들 리포트 목록이 남을 때만 선택 칸 `report_rebuild` 가 생긴다. 관제 D1(`monitoring/schema.sql`)도 그대로다.

## V22.9.76 DB 변경 없음

스키마·RPC·RLS·권한 변경 없음. 예약 자동 반영의 진행 상태가 `accountbook_settings` 의 새 키 `cron_recurring_state_v22976` 한 행에 저장된다. 예전 커서 키 `cron_recurring_cursor_v22930` 은 더 읽지 않으며 지우지 않는다. /ready 필수 표에 users·accountbook_budgets·accountbook_recurring 를 더했다(세 표 모두 운영에 있음, DEPLOYMENT_MATRIX V22.9.76 절).

## V22.9.75 DB 변경 없음

네이버 소유 확인용 공개 홈 메타 추가뿐이며 SQL·스키마·RPC·RLS·권한 변경 없음.

## V22.9.69 SQL 판단

설명서 허브 변경에는 SQL·스키마·RPC·환경변수·Secret 변경이 없습니다.

## V22.9.67 SQL 판단

버튼 이름·흐름 반복 방지·안내 축약에는 SQL·스키마·RPC·환경변수·Secret 변경이 없습니다.

## V22.9.65 SQL 판단

버튼형 사용 설명서에는 SQL·스키마·RPC·환경변수·Secret 변경이 없습니다.

## V22.9.64 SQL 판단

단톡방 입장 문구·버튼 순서 변경에는 SQL·스키마·RPC·환경변수·Secret 변경이 없습니다.

## V22.9.63 SQL 판단

브랜드·공개 푸터 링크 수정에는 SQL·스키마·RPC·환경변수·Secret 변경이 없습니다. 2026-10-19 운영 Worker 배포에서도 DB migration을 실행하지 않았습니다.

## V22.9.62 SQL 판단

대출 표시 수정에는 SQL 변경이 없습니다. 2026-10-18에 적용한 V61 수명주기 migration을 재실행하거나 되돌리지 않습니다. 잔존 테스트 계정 정리는 별도 승인·대상 검증을 거치는 데이터 정리 작업이며 이 릴리스의 migration이 아닙니다.

## V22.9.61-LIFECYCLE-INTEGRATION 독립 배포 준비본

기존 관제는 유지하고 V61 필수 DB 계약과 복구 준비를 먼저 진행합니다. 이 사본은 my-lucian-contract-v61의 실제 파일 863개를 보존 복사한 별도 배포 준비본입니다. 원본 후보는 변경하지 않았습니다.

전환 모드는 일반 서비스입니다. hold는 /health 외 HTTP와 모든 scheduled 업무를 차단합니다. probe도 일반 요청과 scheduled를 차단하며, 명시적 점검 헤더와 기존 관리자 인증이 함께 있는 HTTP 요청만 원래 인증·CSRF·업무 처리로 전달합니다. 관리자 인증을 우회하거나 다른 사용자의 권한을 추가하지 않습니다. 최종 main 승격이 일반 서비스 재개 동작입니다.

전환용 소스의 변경은 router 진입점 차단과 버전 표기뿐입니다. 이를 제거하면 동결 원본 Worker 바이트와 일치하는지 생성 과정에서 확인합니다. 준비본을 만든 사실은 운영 적용 완료를 의미하지 않습니다. 실제 결과와 SQL·순서·복구·배포 조건은 D:/Github_Kakao_Account/review-artifacts/v61-release-preparation-2026-10-17의 인계 자료를 따릅니다.

## V22.9.61 SQL 상태

별도 V61 후보에서 V60의 실제 파일 853개를 승계하고 새 수명주기 RPC를 Worker에 연결했습니다. 소속 등록·전체 expected 텍스트 CAS·일반/관리자 가져오기·생성 실패 보상 삭제·가져온 거래의 카카오 복구를 대조했습니다. 삭제는 전체 저장값 확인과 조건부 완료 뒤 새 purge를 호출하며 import metadata를 별도 HTTP로 삭제하지 않습니다. 원문·토큰이 없고 값도 확인되지 않은 pending은 자동 해제하지 않습니다.

수명주기 SQL은 승인된 로컬 합성 PostgreSQL에서 검증하는 별도 계약입니다. 구형 관리자 REST 출처 backup_import_v19_3도 직접 쓰기 차단에 포함하며, 새 계약의 삭제 취소는 두 가져오기 출처와 원래 ID를 보존합니다. V60 원본과 이전 증거를 수정하지 않았습니다. 운영 SQL·업로드·배포·커밋·푸시는 실행하지 않았습니다. 운영 적용안은 전체 스키마·전환 조건 확인 전까지 실행을 차단합니다. V61 호환 복구 후보를 사용하며 V44로 단순 복귀하지 않습니다. 정본은 docs/codex/LIFECYCLE_INTEGRATION_V22_9_61.md와 외부 RESULT.json입니다.

## V22.9.60 SQL 상태

이 후보는 R2 SQL과 대출 이력 합계 회귀를 반영한 로컬 준비본입니다. R1 제안은 대체되었으며 운영 적용 대상이 아닙니다. R2는 별도 승인으로 격리 PostgreSQL 17.11에서 검증되었지만 운영 DB는 변경하지 않았습니다. 정본은 `docs/codex/CONTRACT_PREPARATION_V22_9_60.md`입니다. 가져오기·삭제의 DB 원자성 제안은 아직 Worker에 연결하지 않았습니다. 이 후보를 운영에 배포하지 않습니다. SQL 검증, Worker 연결과 복구 후보, 최종 회귀, 운영 CPU·실기기 검증이 남아 있습니다.

## V22.9.59 (local · 검토문만 작성)

저장된 v2280 정의의 잔액 검증 블록만 바꾸어 loan·credit_card에 음수를 허용하고 절댓값 9조원 상한을 유지하는 검토 SQL, 원상복구문, 카탈로그 확인문과 적용·실패 대응 절차를 docs/db-review/v22959에 작성했습니다. 줄바꿈 정규화 외 다른 함수 본문·권한·search_path·이력 계약은 유지합니다. 실제 SQL이나 업무 RPC를 실행하지 않았고 RLS·GRANT·환경변수·Secret을 변경하지 않았습니다. 가계부 삭제와 가져오기 상태의 DB 원자성 확장은 설계 검토로만 남깁니다.

## V22.9.58 (local)

SQL·스키마·RPC 정의·RLS·GRANT·인덱스·운영 데이터 변경이나 실행이 없습니다. 관측 계산은 기존 거래 GET의 메타데이터와 메모리 계산을 재사용합니다. 예산/정기 strict 배열 검증만 보강하며 전역 optionalSupabase나 정기 저장·Cron·last_applied_month를 변경하지 않습니다. 정산 완료는 기존 settings RMW 경로이며 새 완료 RPC나 환급 영속 저장을 추가하지 않습니다.

## V22.9.57 (local)

SQL·스키마·RPC 정의·RLS·GRANT·인덱스·운영 데이터와 설정을 변경하거나 실행하지 않습니다. 분석 전용 거래 GET의 동일 요청에 Prefer: count=exact를 사용합니다. 정확한 집계의 DB 비용과 동시 변경 한계를 기록하며 별도 HEAD/COUNT, 운영 max-rows 변경, 새 집계 RPC를 추가하지 않습니다.

## V22.9.56 (local)

새 SQL/RPC/테이블은 만들거나 실행하지 않습니다. V55의 원본별 accountbook_settings 키를 유지하며 같은 가계부 임대와 revision 조건으로 preview 상태·매핑 해시/리비전·기준일·사용 여부만 추가합니다. 원본 텍스트/파일/샘플은 영속 상태에 저장하지 않습니다. 이미 사용했거나 pending인 원본의 보호 상태를 만료나 화면 이동으로 초기화하지 않습니다.

## V22.9.55 (local)

SQL·스키마·RLS·GRANT·RPC 정의·인덱스 변경과 실행은 없습니다. 가져오기는 기존 원자적 RPC를 사용합니다. 결과 불명확 원본의 고정 ID/저장값 해시는 기존 accountbook_settings의 my_import_source_v22955 키로 관리하며 원문을 보관하지 않습니다.

## V22.9.54

SQL 실행과 스키마·RLS·GRANT·RPC 정의·인덱스 변경은 없습니다. 기존 설정·잠금 계약은 외부 fetch를 차단한 메모리 픽스처에서만 검증합니다. 환급 연결에는 DB 수명주기와 완료 최신성을 함께 검증하는 계약이 필요하지만 이번에는 SQL을 작성하거나 적용하지 않습니다. 알려진 nlu_failure_samples 정리는 mock DELETE로만 확인합니다. unrecognized_inputs에는 새 삭제 경로를 추가하지 않습니다.

## V22.9.53

운영 SQL 실행과 스키마·RLS·GRANT·RPC 정의·인덱스 변경은 없습니다. 기존 교체 RPC와 잠금 정의를 그대로 사용하며 로컬 합성 RPC와 SQLite 메모리 검증만 수행합니다.

## V22.9.52

SQL 실행과 스키마·RLS·GRANT·RPC 정의·인덱스 변경은 없습니다. 기존 accountbook_replace_budget_plan_v227을 합성 메모리 픽스처에서 호출합니다. 정상 응답 뒤 같은 대상의 정확한 행 집합을 엄격하게 확인하며 실제 사용자 데이터는 사용하지 않습니다.

## V22.9.51

SQL 실행과 스키마·RLS·GRANT·RPC·인덱스 변경이 없습니다. 기존 로컬 픽스처와 저장 경로만 사용합니다.

## V22.9.50

SQL·스키마·RLS·GRANT·RPC·인덱스 변경과 실행이 없습니다. 기존 거래 저장 경로와 권한 계약을 유지합니다.

## V22.9.49

SQL·스키마·RLS·GRANT·RPC·인덱스 변경과 실행이 없습니다. 입력 UI는 기존 거래 저장 경로와 V22.9.48의 분류 조회를 사용합니다.

## V22.9.48

SQL·스키마·RLS·GRANT·RPC·인덱스 변경과 실행이 없습니다. 기존 REST 조회·설정·분류 로직을 재사용하며 새 저장소나 분류 표를 만들지 않습니다.

## V22.9.47

SQL·스키마·RPC·RLS·GRANT·인덱스를 변경하거나 실행하지 않았습니다. 기존 accountbook_delete_transaction_v227의 deleted=true·id 응답 계약을 그대로 사용하며 QA 픽스처만 기존 계약에 맞췄습니다. 거래 존재 확인은 같은 가계부·정확한 ID의 기존 transactions 읽기 경로를 사용합니다.

## V22.9.45

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 운영 SQL을 실행하지 않았으며 V22.8.46 적용 완료 SQL을 재실행하지 않습니다. 선택 분류 표 부재 상태의 설정 분류 대체를 유지합니다.

## V22.9.44

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 응답 예산과 방 기록 경로의 조회 순서만 바뀝니다.

## V22.9.43

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다.

- 구성원 권한은 기존 `accountbook_settings`에 `household_member_policy_v22943:<가계부 ID>` 한 줄로 저장합니다. 가계부를 삭제하면 Worker가 이 줄을 지웁니다.
- 단톡방 자동 참여는 기존 `household_members`에 `member` 행을 넣거나 `pending`을 `member`로 바꿉니다.
- `household_members.role` 허용값(V22.8.46)은 바꾸지 않았습니다.

## V22.9.41

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 관리자 로그인 복귀와 옛 관리자 화면 내비 스타일은 데이터베이스를 바꾸지 않습니다.

## V22.9.40

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 광고 게이트·생활비 가이드 글·www 정본·관제 알림 채널은 데이터베이스를 바꾸지 않습니다.

## V22.9.39

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 가상 체험과 익명 공개 가이드 검증은 데이터베이스를 읽거나 쓰지 않습니다. 실제 금융 기록을 생성·수정·삭제하지 않았습니다.

## V22.9.38

SQL·스키마·RPC·RLS·GRANT·인덱스 변경은 없습니다. 카드 목표는 기존 `accountbook_settings`의 가계부별 키를 사용합니다. 삭제 RPC 뒤의 추가 키 정리는 Worker에서 같은 설정 잠금 안에 수행하며, 추가 DELETE 실패는 정리 대기 이벤트로 기록합니다. 실제 데이터베이스에는 연결하거나 쓰지 않았습니다.

## V22.9.27

DB 스키마·SQL·RPC·RLS·GRANT·인덱스 변경은 없습니다.
로그인 전 미리보기는 정적 가상 HTML이며 DB 읽기와 쓰기를 수행하지 않습니다. 운영 수동 `accountbook_apply_recurring_v227`의 29~31일 SQL 복원은 이번 범위에서 하지 않습니다.

## V22.9.26

DB 스키마·SQL·RPC·RLS·GRANT·인덱스 변경은 없습니다.
새 회귀 검사는 독립 메모리 픽스처에서 Supabase 503 응답을 흉내 내며 실제 DB에는 연결하지 않습니다.

## V22.9.25

DB 스키마·SQL·RPC·RLS·GRANT·인덱스 변경은 없습니다.
가져오기 회귀 검증에 기존 원자적 가져오기 RPC의 선택적 모형을 추가했습니다.
이 모형은 독립 메모리 픽스처에서만 동작하며 실제 DB에는 연결하지 않습니다.

## V22.9.24

신규 SQL·스키마·RLS·GRANT·RPC·인덱스 변경은 없습니다.
합성 픽스처와 SQLite 메모리에서만 검증하며 실제 거래 데이터와 운영 DB를 변경하지 않습니다.
V22.9.23에서 적용한 관제 D1 스키마는 재실행할 필요가 없습니다.

## V22.9.23

2026-10-01: 신규 관제 D1 `malhaebook-monitor`에 `monitoring/schema.sql`과 동일한
테이블 5개·인덱스 1개를 Cloudflare Console에서 적용하고 sqlite_master로 확인했습니다.
기존 Supabase 테이블과 실제 거래 데이터는 변경하지 않았습니다.

아래에는 이전 버전의 기록을 보존합니다.

## V22.9.22 종합 관제

- Supabase 스키마·RLS·RPC·인덱스 변경은 없습니다.
- 신규 관제 전용 D1의 테이블과 인덱스를 `monitoring/schema.sql`로 준비했습니다.
- 로컬 메모리 SQLite에서만 적용·검증했으며 운영 D1 SQL은 아직 실행하지 않았습니다.
- 승인 후 신규 저장소에만 적용하며 사용자 거래 테이블에 적용하지 않습니다.

# SQL 적용 이력과 현재 판정

## V22.9.21

- 신규 SQL·스키마·RLS·RPC·인덱스 변경은 없습니다.
- Worker의 상태 조회 실패 처리와 중복 확인 동시성만 변경합니다.
- 실제 사용자 데이터 정리나 재생성은 수행하지 않습니다.

## V22.9.20

- 신규 SQL·스키마·RLS·RPC·인덱스 변경은 없습니다.
- 이름·공개 도메인·카카오 콜백 설정을 전환하며 기존 사용자와 가계부 데이터를 유지합니다.
- DB 변경 없이 검증된 `src/index.js` 전체로 교체합니다.
- 운영 변수와 외부 콘솔 적용 순서는 `00_READ_FIRST_V22_9_20.md`를 따릅니다.

## V22.8 기록

V22.8.x 절 36개는 2026-10-19 에 `docs/archive/SQL_HISTORY_V22_8.md` 로 옮겼습니다.

## 최근 버전

| 버전 | 업데이트 때 SQL 실행 | 비고 |
|---|---:|---|
| V22.8.20 | 없음 | 카카오 수정·삭제·복구 V4·웹 인라인 피드백 |
| V22.8.19 | 없음 | 전체 색상·대비 회귀 보정 |
| V22.8.17 | 없음 | AdSense 심사 안전·V2 홈/달력/분석 UX |
| V22.8.16 | 없음 | 사용자 화면 전체 대비 |
| V22.8.15 | 없음 | 다크 인증 화면 대비 |
| V22.8.14 | 없음 | 홈 전체 조회 버튼 대비 |
| V22.8.13 | 없음 | 다크모드 전체 보정 |
| V22.8.12 | 없음 | 접근성 테마·대비 |
| V22.8.11 | 없음 | 홈 UX 셸 확장 |
| V22.8.10 | 없음 | 홈 성능·공통 자원 |
| V22.8.9 | 없음 | 계정·가계부 보안 분리 |
| V22.8.8 | 없음 | UX 피드백 |
| V22.8.7 | 없음 | 카카오 그룹 응답 |
| V22.8.6 | 없음 | 영수증 안정화 |
| V22.8.5 | 없음 | 모바일 접근·메뉴 |
| V22.8.4 | 없음 | UI·성능 재검증 |
| V22.8.3 | 없음 | 안정화 병합 |
| V22.8.2 | 없음 | 인증 안정화 |
| V22.8.1 | 없음 | UI·UX 개편 |
| V22.8.0 | 있음 | 자산·결제수단 기반 스키마 |

과거 SQL 원본은 과거 배포본의 신규 설치·장애 복구 자료입니다. V22.8.20 적용을 위해 실행하지 않습니다. 성능 인덱스는 운영 행 수와 실행 계획에서 병목이 확인될 때만 별도 버전으로 검토합니다.
## V22.9.37 판단

감사 결함 묶음은 Worker 코드만 바꿉니다. 새 SQL 은 없습니다.

- 카카오 삭제·수정이 기존 감사 RPC(`accountbook_delete_transaction_v227`, `accountbook_update_transaction_v227`)를 타면서 `accountbook_transaction_audit.actor_kind`에 새 값 `kakao`가 쌓입니다. 이 열에는 제약이 없습니다.
- 수동 정기 반영은 자격 없는 지출자 규칙이 섞였을 때만 기존 RPC 대신 규칙별 삽입을 씁니다(새 RPC 없음).
- 관제 D1 은 기존 `settings` 표에 `alert:*` 행을 더 씁니다(스키마 변경 없음).

## V22.9.36 판단

카카오 분류 표 대체는 Worker 코드만 바꿉니다. 새 SQL 은 없습니다.

- `accountbook_categories` 표는 운영 DB 에 없는 선택 표이며 이 판에서도 만들지 않습니다. 사용자 분류는 `accountbook_settings`의 `custom_categories:<가계부>`·`category_keywords:<가계부>`로 충분합니다.
- 표 존재 여부와 카카오 기록 수는 읽기 전용 조회로 확인합니다(`docs/ASIDE_V22_9_36.md` 2절).

## V22.9.35 판단

가입 해시 수정은 Worker 코드만 바꿉니다. 새 SQL 은 없습니다.

- 새 해시의 반복 횟수는 100,000 입니다. `accountbook_create_local_user_v227`·`accountbook_set_local_identity_v227`는 `p_credential_iterations`가 100,000 이상이면 받으므로 그대로 씁니다.
- 기존 로컬 계정의 반복 횟수 분포와 V22.9.34 점검 계정이 생기지 않았는지는 읽기 전용 조회로 확인합니다(`docs/ASIDE_V22_9_35.md` 2절).

## V22.9.34 판단

감사 결함 수정은 Worker 코드와 1년 캐시 자산 주소만 바꿉니다. 새 SQL·스키마·인덱스·RLS·GRANT·RPC 는 없습니다.

- 웹 빠른 입력과 카카오 새 기록은 서버가 정한 UUID 를 `transactions.id`로 넣고 `on_conflict=id`(ignore-duplicates)로 중복을 무시합니다. 운영 표가 명시적 id 를 받는지 배포 전에 읽기 전용으로 확인합니다(`docs/ASIDE_V22_9_34.md` 2절).
- 가져오기·기록 수정·예산 계획의 잠금은 기존 `accountbook_operation_locks`를 씁니다(`transaction-import:<가계부>`, `transaction-edit:<기록>`, `budget-plan:<가계부>:<월>`).
- SQL 이 있으면 더 나은 방식(수정 RPC 의 비교 후 저장, `client_request_id` 칸, 가져오기 RPC 안의 잠금)은 `docs/codex/AUDIT_FINDINGS_V22_9_34.md`에 기록만 했습니다.

## V22.9.33 판단

QA 결함 수정은 Worker 코드와 1년 캐시 자산 주소만 바꿉니다. 새 SQL·스키마·인덱스·RLS·GRANT·RPC 가 없고 기존 SQL 파일을 그대로 보존합니다. 즐겨찾기·거래 수정 이력의 읽기-수정-쓰기는 기존 `accountbook_operation_locks` 기반 가계부 설정 잠금(`withHouseholdSettingsRmw`)을 씁니다.

## V22.9.32 판단

모듈 분리와 배포 스크립트는 저장소 구조와 배포 절차만 바꿉니다. 새 SQL·스키마·인덱스·RLS·GRANT·RPC가 없고, 기존 `01_FIX_RECURRING_MONTH_END_V22_9_29.sql`과 rollback 파일을 그대로 보존합니다. 배포 스크립트는 Cloudflare Workers API만 호출하며 Supabase에 접근하지 않습니다.

## V22.9.31 판단

공동방 첫 기록은 기존 settings의 UNIQUE key, household_members의 UNIQUE(household_id,user_id)와 작업 임대 RPC를 재사용하므로 새 SQL·스키마·인덱스·RLS·GRANT·RPC 변경을 추가하지 않습니다. 자동 참여의 ignore-duplicates INSERT는 기존 제한 역할을 덮어쓰지 않습니다. done/retired/나가기 표식은 기존 V22.8.71 purge의 명시적 설정 prefix 밖에 있으므로 삭제 이후에도 보존합니다. 합성 fixture는 이 실제 prefix 규칙을 모사하며 임의 household ID substring 전체를 삭제하지 않습니다.

기존 `01_FIX_RECURRING_MONTH_END_V22_9_29.sql`과 `02_ROLLBACK_RECURRING_MONTH_END_V22_9_29.sql`을 그대로 보존합니다. 적용 여부 확인과 별도 승인된 정기 forward 함수의 SQL-first 순서를 마친 뒤 V22.9.31 Worker 전체를 교체합니다. 이 작업에서는 SQL·라이브 금융 쓰기·운영 콘솔 변경을 실행하지 않습니다.

## V22.9.30 판단

새 SQL·schema·index를 만들거나 실행하지 않았습니다. V22.9.29의 `01_FIX_RECURRING_MONTH_END_V22_9_29.sql`과 `02_ROLLBACK_RECURRING_MONTH_END_V22_9_29.sql`을 그대로 보존했습니다. 별도 승인된 forward 함수 하나를 먼저 적용한 뒤 V22.9.30 Worker 전체를 교체해야 합니다. 테이블/금융 행/기존 반영월/ACL 변경을 추가하지 않습니다.

기존 users/security FK nesting, 실제 RLS/ACL·RPC 정의와 legacy-only 계정 수는 읽기 전용 metadata/집계 점검으로 확인합니다. 정의가 없는 RPC나 baseline dump를 추정해 생성하지 않습니다. 실제 dump/복구는 `docs/BACKUP_RECOVERY_RUNBOOK.md`의 별도 운영 작업입니다.
