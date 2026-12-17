-- 실행 금지(DO NOT RUN) — 운영자 승인 전.
-- V22.9.175(저장소 전송량): 전역 식별 링크 표(accountbook_settings 의 key = 'user_identity_links' 한 줄, JSON)를 물은 만큼만 읽고 바뀐 별칭만 쓰는 함수 2개.
-- 앱은 별칭 하나를 보려 해도 이 줄 전체를 받았다. 사용자가 늘수록 이 줄이 저장소 전송량의 대부분이 된다.
--   1) accountbook_identity_links_lookup_v229175 — 읽기만(STABLE). 별칭들·한 사용자에게 이어진 별칭·로그인 이름 별칭(local_web:) 가운데 하나로 묻는다.
--   2) accountbook_identity_links_change_v229175 — 앱이 잡은 전역 식별 잠금이 아직 그 요청의 것인지, 별칭마다 지금 사용자가 앱이 읽은 때와 같은지 본 뒤
--      준 별칭만 바꾼다.
-- 이 파일은 함수 2개만 만든다. 표·행·인덱스·RLS·다른 함수·권한(이 함수들 밖)은 바꾸지 않는다. 저장하는 자리와 꼴(한 줄 JSON)도 그대로라 앞 판의 앱도
-- 같은 줄을 읽고 쓴다. 맨 위 RAISE EXCEPTION 줄이 있는 동안에는 실행해도 아무것도 바뀌지 않는다(트랜잭션이 바로 멈춘다).
--
-- 운영 순서:
--   1) Worker V22.9.175 를 배포한다. 운영 변수 AB_IDENTITY_LINKS_LOOKUP 이 없으면 예전처럼 줄 전체를 읽고 쓴다(동작 같음).
--   2) SQL 편집기의 새 쿼리 탭에서 이 파일을 검토한다. 승인 뒤 RAISE EXCEPTION 한 줄만 지우고 실행한다.
--   3) 맨 아래 ‘적용 뒤 확인’(읽기만) 한 행이 기대와 같은지 본다.
--   4) Worker 변수 AB_IDENTITY_LINKS_LOOKUP=rpc 를 넣는다. 저장소가 함수 호출을 거절하면 앱은 10분 동안 예전처럼 줄 전체를 읽고 쓴다.
--   되돌리기: 변수를 지우면 바로 예전 방식이다. 함수까지 지우려면 V22_9_175_IDENTITY_LINKS_RPC_ROLLBACK_REVIEW_ONLY.sql.
--
-- 계약(앱 src/modules/auth/identity-reauth.js 와 짝이다). 앱은 둘 다 POST 본문으로 부른다 — 별칭을 주소(저장소의 요청 기록)에 남기지 않는다:
--   - lookup: p_keys·p_user_id·p_prefix 가운데 꼭 하나만 준다(p_keys 는 50개까지, p_prefix 는 'local_web:' 만). 아니면 identity_links_selector_invalid.
--     답은 {"links": {별칭: 값}} 이다. 맞는 것이 없거나 줄이 없으면 {"links": {}} — 앱은 이 꼴이 아닌 답을 ‘별칭 없음’ 으로 읽지 않는다.
--   - change: p_set = {별칭: 새 값(객체, user_id 글 필수)}, p_expected = {별칭: 앱이 읽은 사용자 번호(없었으면 빈 글)}(p_set 과 같은 별칭), p_lock_owner =
--     앱이 잡은 전역 식별 잠금(settings-rmw:user_identity_links)의 주인 값. 별칭 1~50개. 답은 {"changed": 바꾼 별칭 수}.
--     · 그 잠금이 이 요청의 것이 아니거나 시한이 지났으면 identity_links_lock_lost 로 멈춘다. 늦게 도착한 쓰기가, 잠금을 넘겨받은 다른 요청의 ‘줄 전체 읽기 →
--       쓰기’(계정 통합) 사이에 끼지 않게 한다. 바꾸는 동안 그 잠금 줄을 잡고 있으므로(FOR SHARE) 다 바꾸기 전에는 아무도 잠금을 풀거나 넘겨받지 못한다.
--     · 하나라도 지금 값과 다르면 identity_links_changed 로 멈춘다. 두 경우 모두 아무것도 바꾸지 않고, 앱은 이번 잇기를 그만둔다(다음 말이 새로 읽고 판단한다).
--     · 줄을 기다리는 시간은 2초까지다(lock_timeout — 넘으면 55P03, 아무것도 바꾸지 않는다). 누가 설정 줄을 오래 쥐고 있어도, 이 함수가 잡은 잠금 줄 때문에
--       다른 요청이 전역 식별 잠금을 풀거나 잡지 못하고 기다리는 시간이 그만큼으로 끝난다.
--     · 다른 별칭은 그대로 두고, 지우는 길은 없다.
--   - 값이 JSON 객체가 아니면 두 함수 모두 오류다(빈 값으로 답하거나 덮어쓰지 않는다). 빈 글과 NULL 만 ‘아직 없음’ 이다(앱과 같다).
--   - 두 함수 모두 SECURITY INVOKER 이고 service_role 만 부를 수 있다.
BEGIN;
DO $review_only$ BEGIN RAISE EXCEPTION 'v229175_review_only_identity_links_rpc_approval_required'; END $review_only$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 사전 확인: 쓰는 칸들의 형, 같은 이름의 함수가 없음, 지금 그 줄이 JSON 객체이고 별칭마다 사용자 번호(비어 있지 않은 글)가 있음 — 앱은 사용자 번호가 없는 값이 든
-- 답을 받지 않고 표 전체 읽기로 돌아간다.
DO $preflight$
DECLARE
  v_links jsonb;
BEGIN
  IF (SELECT count(*) FROM pg_attribute a WHERE NOT a.attisdropped AND (
        (a.attrelid = to_regclass('public.accountbook_settings') AND a.attname IN ('key', 'value') AND a.atttypid = 'text'::regtype)
        OR (a.attrelid = to_regclass('public.accountbook_operation_locks') AND a.attname IN ('operation_key', 'owner') AND a.atttypid = 'text'::regtype)
        OR (a.attrelid = to_regclass('public.accountbook_operation_locks') AND a.attname = 'locked_until' AND a.atttypid = 'timestamptz'::regtype))) <> 5 THEN
    RAISE EXCEPTION 'v229175_tables_changed';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
              AND p.proname IN ('accountbook_identity_links_lookup_v229175', 'accountbook_identity_links_change_v229175')) THEN
    RAISE EXCEPTION 'v229175_functions_already_exist';
  END IF;
  SELECT nullif(s.value, '')::jsonb INTO v_links FROM public.accountbook_settings s WHERE s.key = 'user_identity_links';
  v_links := coalesce(v_links, '{}'::jsonb);
  IF jsonb_typeof(v_links) <> 'object' THEN RAISE EXCEPTION 'identity_links_invalid_shape'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(v_links) AS e WHERE jsonb_typeof(e.value -> 'user_id') IS DISTINCT FROM 'string' OR btrim(e.value ->> 'user_id') = '') THEN
    RAISE EXCEPTION 'v229175_identity_links_invalid_entry';
  END IF;
END
$preflight$;

CREATE FUNCTION public.accountbook_identity_links_lookup_v229175(
  p_keys text[] DEFAULT NULL,
  p_user_id text DEFAULT NULL,
  p_prefix text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $lookup$
DECLARE
  v_links jsonb;
  v_found jsonb;
BEGIN
  IF num_nonnulls(p_keys, p_user_id, p_prefix) <> 1 OR cardinality(p_keys) > 50 OR p_user_id = '' OR p_prefix <> 'local_web:' THEN
    RAISE EXCEPTION 'identity_links_selector_invalid';
  END IF;
  SELECT nullif(s.value, '')::jsonb INTO v_links FROM public.accountbook_settings s WHERE s.key = 'user_identity_links';
  v_links := coalesce(v_links, '{}'::jsonb);
  IF jsonb_typeof(v_links) <> 'object' THEN RAISE EXCEPTION 'identity_links_invalid_shape'; END IF;
  IF p_keys IS NOT NULL THEN
    SELECT jsonb_object_agg(k, v_links -> k) INTO v_found FROM unnest(p_keys) AS k WHERE v_links ? k;
  ELSE
    SELECT jsonb_object_agg(e.key, e.value) INTO v_found FROM jsonb_each(v_links) AS e
     WHERE CASE WHEN p_user_id IS NOT NULL THEN e.value ->> 'user_id' = p_user_id ELSE left(e.key, char_length(p_prefix)) = p_prefix END;
  END IF;
  RETURN jsonb_build_object('links', coalesce(v_found, '{}'::jsonb));
END
$lookup$;

CREATE FUNCTION public.accountbook_identity_links_change_v229175(p_set jsonb, p_expected jsonb, p_lock_owner text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path TO 'pg_catalog', 'pg_temp'
SET lock_timeout TO '2s'
AS $change$
DECLARE
  v_raw text;
  v_links jsonb;
  v_keys text[];
BEGIN
  IF jsonb_typeof(p_set) IS DISTINCT FROM 'object' OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'identity_links_change_invalid';
  END IF;
  SELECT array_agg(k) INTO v_keys FROM jsonb_object_keys(p_set) AS k;
  IF coalesce(cardinality(v_keys), 0) NOT BETWEEN 1 AND 50 OR (SELECT count(*) FROM jsonb_object_keys(p_expected)) <> cardinality(v_keys) OR EXISTS (
    SELECT 1 FROM jsonb_each(p_set) AS e
     WHERE btrim(e.key) = '' OR jsonb_typeof(e.value) <> 'object' OR jsonb_typeof(e.value -> 'user_id') IS DISTINCT FROM 'string'
        OR btrim(e.value ->> 'user_id') = '' OR jsonb_typeof(p_expected -> e.key) IS DISTINCT FROM 'string'
  ) THEN
    RAISE EXCEPTION 'identity_links_change_invalid';
  END IF;

  -- 앱이 잡은 전역 식별 잠금이 아직 이 요청의 것인지 보고, 다 바꿀 때까지 그 잠금 줄을 잡아 둔다.
  PERFORM 1 FROM public.accountbook_operation_locks AS l
    WHERE l.operation_key = 'settings-rmw:user_identity_links' AND l.owner = p_lock_owner AND l.locked_until > clock_timestamp()
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_links_lock_lost'; END IF;

  SELECT s.value INTO v_raw FROM public.accountbook_settings s WHERE s.key = 'user_identity_links' FOR UPDATE;
  IF NOT FOUND THEN INSERT INTO public.accountbook_settings (key, value) VALUES ('user_identity_links', '{}'); END IF;
  v_links := coalesce(nullif(v_raw, ''), '{}')::jsonb;
  IF jsonb_typeof(v_links) <> 'object' THEN RAISE EXCEPTION 'identity_links_invalid_shape'; END IF;
  -- 앱이 읽은 뒤 누가 그 별칭을 바꿨으면 멈춘다.
  IF EXISTS (SELECT 1 FROM unnest(v_keys) AS k WHERE coalesce(btrim(v_links -> k ->> 'user_id'), '') <> p_expected ->> k) THEN
    RAISE EXCEPTION 'identity_links_changed';
  END IF;

  UPDATE public.accountbook_settings SET value = (v_links || p_set)::text WHERE key = 'user_identity_links';
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_links_change_failed'; END IF;
  RETURN jsonb_build_object('changed', cardinality(v_keys));
END
$change$;

REVOKE ALL ON FUNCTION public.accountbook_identity_links_lookup_v229175(text[], text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accountbook_identity_links_lookup_v229175(text[], text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accountbook_identity_links_lookup_v229175(text[], text, text) TO service_role;
REVOKE ALL ON FUNCTION public.accountbook_identity_links_change_v229175(jsonb, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accountbook_identity_links_change_v229175(jsonb, jsonb, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accountbook_identity_links_change_v229175(jsonb, jsonb, text) TO service_role;
COMMENT ON FUNCTION public.accountbook_identity_links_lookup_v229175(text[], text, text) IS 'V22.9.175 식별 링크 표에서 물은 것만 읽는다. service_role 전용.';
COMMENT ON FUNCTION public.accountbook_identity_links_change_v229175(jsonb, jsonb, text) IS 'V22.9.175 식별 링크 표의 준 별칭만, 잠금이 그 요청의 것이고 지금 사용자가 예상과 같을 때 바꾼다. service_role 전용.';
COMMIT;
NOTIFY pgrst, 'reload schema';

-- 적용 뒤 확인(읽기만, 바꾸는 것 없음, 별칭·사용자 번호는 찍지 않는다). 기대: 한 행, functions = 2, 나머지는 모두 true(빈칸이면 맞지 않은 것이다).
WITH f AS (
  SELECT p.oid, p.proname, p.provolatile, p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname IN ('accountbook_identity_links_lookup_v229175', 'accountbook_identity_links_change_v229175')
), t AS (
  SELECT coalesce(max(nullif(s.value, '')), '{}')::jsonb AS links FROM public.accountbook_settings s WHERE s.key = 'user_identity_links'
), one AS (
  SELECT e.key AS alias, e.value ->> 'user_id' AS uid FROM t, jsonb_each(t.links) AS e WHERE e.value ->> 'user_id' <> '' ORDER BY e.key LIMIT 1
)
SELECT (SELECT count(*) FROM f) AS functions,
       (SELECT bool_and(NOT prosecdef AND provolatile = CASE WHEN proname LIKE '%lookup%' THEN 's' ELSE 'v' END) FROM f) AS invoker_and_volatility,
       (SELECT bool_and(has_function_privilege('service_role', oid, 'EXECUTE') AND NOT has_function_privilege('anon', oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', oid, 'EXECUTE')) FROM f) AS service_role_only,
       public.accountbook_identity_links_lookup_v229175(p_keys => ARRAY['skill_identity:v229175-none']) IS NOT DISTINCT FROM '{"links": {}}'::jsonb AS unknown_key_is_empty,
       NOT EXISTS (SELECT 1 FROM one) OR (SELECT public.accountbook_identity_links_lookup_v229175(p_keys => ARRAY[alias]) IS NOT DISTINCT FROM
         jsonb_build_object('links', jsonb_build_object(alias, t.links -> alias)) FROM one) AS by_key_same,
       NOT EXISTS (SELECT 1 FROM one) OR (SELECT public.accountbook_identity_links_lookup_v229175(p_user_id => uid) IS NOT DISTINCT FROM
         jsonb_build_object('links', (SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(t.links) AS e WHERE e.value ->> 'user_id' = uid)) FROM one) AS by_user_same,
       public.accountbook_identity_links_lookup_v229175(p_prefix => 'local_web:') IS NOT DISTINCT FROM
         jsonb_build_object('links', coalesce((SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(t.links) AS e WHERE e.key LIKE 'local\_web:%'), '{}'::jsonb)) AS by_prefix_same
  FROM t;
