-- 실행 금지(DO NOT RUN) — 운영자 승인 전.
-- V22.9.175 되돌리기: 식별 링크 함수 2개만 지운다. 표·행은 바뀌지 않는다(적용 SQL 도 바꾸지 않았다).
-- 먼저 Worker 변수 AB_IDENTITY_LINKS_LOOKUP 을 지운다. 지우지 않아도 앱은 함수가 없다는 답(PGRST202)을 보고 줄 전체를 읽고 쓰는 예전 방식으로 돌아간다.
-- 맨 위 RAISE EXCEPTION 줄이 있는 동안에는 실행해도 아무것도 바뀌지 않는다.
BEGIN;
DO $review_only$ BEGIN RAISE EXCEPTION 'v229175_review_only_identity_links_rpc_rollback_approval_required'; END $review_only$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DROP FUNCTION IF EXISTS public.accountbook_identity_links_lookup_v229175(text[], text, text);
DROP FUNCTION IF EXISTS public.accountbook_identity_links_change_v229175(jsonb, jsonb, text);
COMMIT;
NOTIFY pgrst, 'reload schema';

-- 지운 뒤 확인(읽기만): 0 행이어야 한다.
SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('accountbook_identity_links_lookup_v229175', 'accountbook_identity_links_change_v229175');
