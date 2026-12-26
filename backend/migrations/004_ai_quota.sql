-- Apply after 002_runtime_support.sql, before deploying the new backend.
BEGIN;
CREATE OR REPLACE FUNCTION public.try_consume_ai_usage(p_user_id text, p_daily_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF p_daily_limit IS NULL OR p_daily_limit <= 0 THEN
        RETURN false;
    END IF;
    INSERT INTO public.ai_usage AS usage (user_id, date, count)
    VALUES (p_user_id, (now() AT TIME ZONE 'Asia/Taipei')::date, 1)
    ON CONFLICT (user_id, date) DO UPDATE
        SET count = usage.count + 1, updated_at = now()
        WHERE usage.count < p_daily_limit;
    RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.try_consume_ai_usage(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_consume_ai_usage(text, integer) TO service_role;
REVOKE ALL ON public.ai_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_usage TO service_role;
COMMIT;
