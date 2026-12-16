-- 실행 금지(DO NOT RUN) — 운영자 승인 전.
-- V22.9.172(Supabase 전송량): 전역 식별 링크 표(accountbook_settings key='user_identity_links', 약 0.8MB JSON 한 줄)에서
-- 요청한 키만 돌려주는 읽기 전용 함수 1개. 표·행·권한(이 함수 밖)은 바꾸지 않는다.
-- 앱 src/modules/auth/identity-reauth.js 의 fetchUserIdentityLinksForKeys 가 GET /rest/v1/rpc 로 부른다(읽기만 하는 판정, STABLE 이라 GET 이 된다).
-- 맨 위 RAISE EXCEPTION 줄이 있는 동안에는 실행해도 아무것도 바뀌지 않는다(트랜잭션이 바로 멈춘다).
--
-- 운영 순서:
--   1) Worker V22.9.172 을 배포한다. AB_IDENTITY_LINKS_LOOKUP 설정이 없으면 예전처럼 표 전체를 읽는다(동작 같음).
--   2) SQL 편집기의 새 쿼리 탭에서 이 파일을 검토한다. 승인 뒤 RAISE EXCEPTION 한 줄만 지우고 실행한다.
--   3) 맨 아래 '적용 뒤 확인'(읽기만)으로 함수·권한을 본다.
--   4) Worker 변수 AB_IDENTITY_LINKS_LOOKUP=rpc 를 넣는다. 함수가 없으면 앱은 10분마다 한 번 확인하고 표 전체 읽기로 돌아간다.
--   되돌리기: AB_IDENTITY_LINKS_LOOKUP 을 지우면 바로 예전 읽기다. 함수까지 지우려면 V22_9_172_IDENTITY_LINKS_LOOKUP_ROLLBACK_REVIEW_ONLY.sql.
--
-- 계약:
--   - p_keys 가 비었거나 NULL 이면 {} 를 돌려준다. 50개를 넘으면 오류(raise 기본 번호 P0001 — 저장소 SQL 은 오류 번호를 따로 정하지 않는다)다.
--   - 표 행이 없거나 값이 빈 글이면 {} 다(앱 parseStrictSettingsObject 와 같다).
--   - 값이 JSON 이 아니면 22P02, 객체가 아니면 P0001(identity_links_invalid_shape) 오류다. 앱은 이 오류를 빈 값으로 보지 않는다(V22.9.26).
--   - 답은 요청한 키 가운데 표에 있는 것만 담은 객체다. 함수는 SECURITY INVOKER 이고 service_role 만 부를 수 있다.
BEGIN;
DO $review_only$ BEGIN RAISE EXCEPTION 'v229172_review_only_identity_links_lookup_approval_required'; END $review_only$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.accountbook_identity_links_lookup(p_keys text[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $lookup$
DECLARE
  v_raw text;
  v_links jsonb;
BEGIN
  IF p_keys IS NULL OR cardinality(p_keys) = 0 THEN RETURN '{}'::jsonb; END IF;
  IF cardinality(p_keys) > 50 THEN RAISE EXCEPTION 'identity_links_lookup_too_many_keys'; END IF;
  SELECT s.value INTO v_raw FROM public.accountbook_settings s WHERE s.key = 'user_identity_links' LIMIT 1;
  IF v_raw IS NULL OR v_raw = '' THEN RETURN '{}'::jsonb; END IF;
  v_links := v_raw::jsonb;
  IF jsonb_typeof(v_links) <> 'object' THEN RAISE EXCEPTION 'identity_links_invalid_shape'; END IF;
  RETURN coalesce((SELECT jsonb_object_agg(k, v_links -> k) FROM unnest(p_keys) AS k WHERE k IS NOT NULL AND v_links ? k), '{}'::jsonb);
END
$lookup$;

REVOKE ALL ON FUNCTION public.accountbook_identity_links_lookup(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accountbook_identity_links_lookup(text[]) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accountbook_identity_links_lookup(text[]) TO service_role;
COMMIT;
NOTIFY pgrst, 'reload schema';

-- 적용 뒤 확인(읽기만): 함수 1행, 권한은 service_role 만 true 여야 한다.
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_exec
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'accountbook_identity_links_lookup';
-- 없는 키만 물으면 {} 여야 한다.
SELECT public.accountbook_identity_links_lookup(ARRAY['skill_identity:__v229172_check__']) AS empty_answer;
