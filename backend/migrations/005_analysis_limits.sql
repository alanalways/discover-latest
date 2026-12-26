-- Apply after 004. Keep the old RPC available during a rolling deployment.
BEGIN;
CREATE TABLE IF NOT EXISTS public.ai_request_windows (
    user_id text PRIMARY KEY,
    accepted_at timestamptz[] NOT NULL DEFAULT '{}'
);
REVOKE ALL ON public.ai_request_windows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_request_windows TO service_role;

CREATE OR REPLACE FUNCTION public.consume_analysis_quota(
    p_user_id text, p_daily_limit integer, p_minute_limit integer
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    recent timestamptz[];
    current_timepoint timestamptz;
BEGIN
    -- Serialize requests for this user across all API workers, including midnight.
    INSERT INTO public.ai_request_windows(user_id) VALUES (p_user_id)
        ON CONFLICT DO NOTHING;
    SELECT accepted_at INTO STRICT recent FROM public.ai_request_windows
        WHERE user_id = p_user_id FOR UPDATE;
    current_timepoint := clock_timestamp();
    recent := ARRAY(SELECT stamp FROM unnest(recent) AS stamp
                    WHERE stamp > current_timepoint - interval '60 seconds');
    IF p_minute_limit IS NULL OR cardinality(recent) >= p_minute_limit THEN
        RETURN 'minute';
    END IF;
    IF p_daily_limit IS NULL OR p_daily_limit <= 0 THEN
        RETURN 'daily';
    END IF;
    INSERT INTO public.ai_usage AS usage (user_id, date, count)
    VALUES (p_user_id, (current_timepoint AT TIME ZONE 'Asia/Taipei')::date, 1)
    ON CONFLICT (user_id, date) DO UPDATE
        SET count = usage.count + 1, updated_at = current_timepoint
        WHERE usage.count < p_daily_limit;
    IF NOT FOUND THEN
        RETURN 'daily';
    END IF;
    UPDATE public.ai_request_windows SET accepted_at = array_append(recent, current_timepoint)
        WHERE user_id = p_user_id;
    RETURN 'accepted';
END;
$$;
REVOKE ALL ON FUNCTION public.consume_analysis_quota(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_analysis_quota(text, integer, integer) TO service_role;
COMMIT;
