-- PostgREST executes each RPC in a single transaction.
CREATE OR REPLACE FUNCTION public.replace_portfolio(p_user_id text, p_holdings jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    inserted integer;
BEGIN
    IF nullif(trim(p_user_id), '') IS NULL OR jsonb_typeof(p_holdings) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'invalid portfolio';
    END IF;
    -- A row lock alone cannot serialize replacements of an empty portfolio.
    PERFORM pg_advisory_xact_lock(hashtextextended('portfolio:' || p_user_id, 0));
    DELETE FROM public.portfolios WHERE user_id = p_user_id;
    IF EXISTS (SELECT FROM public.portfolios WHERE user_id = p_user_id) THEN
        RAISE EXCEPTION 'incomplete deletion';
    END IF;
    INSERT INTO public.portfolios(user_id, symbol, shares, avg_price)
    SELECT p_user_id, symbol, shares, avg_cost
    FROM jsonb_to_recordset(p_holdings) AS h(symbol text, shares integer, avg_cost numeric)
    WHERE length(symbol) <= 20 AND symbol ~ '^[A-Z0-9][A-Z0-9.-]*$' AND shares > 0
      AND avg_cost >= 0 AND avg_cost < 'Infinity'::numeric;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> jsonb_array_length(p_holdings) THEN
        RAISE EXCEPTION 'invalid portfolio item';
    END IF;
    RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.set_subscription(p_user_id text, p_tier text, p_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    IF nullif(trim(p_user_id), '') IS NULL OR p_tier NOT IN ('free','pro','premium') THEN
        RAISE EXCEPTION 'invalid subscription';
    END IF;
    INSERT INTO public.user_subscriptions(user_id, tier, expires_at)
    VALUES (p_user_id, p_tier, p_expires_at)
    ON CONFLICT (user_id) DO UPDATE SET tier = excluded.tier,
        expires_at = excluded.expires_at, updated_at = now();
    IF NOT FOUND THEN RAISE EXCEPTION 'subscription write failed'; END IF;
    -- Existing admin lists display the mirrored tier.
    UPDATE public.users SET tier = p_tier, updated_at = now() WHERE id = p_user_id;
    RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.review_upgrade(p_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    req public.pending_upgrades%ROWTYPE;
BEGIN
    IF p_action IS NULL OR p_action NOT IN ('approve','reject') THEN
        RAISE EXCEPTION 'invalid action';
    END IF;
    SELECT * INTO req FROM public.pending_upgrades WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('status','missing'); END IF;
    IF req.status <> 'pending' THEN RETURN jsonb_build_object('status','conflict'); END IF;
    IF p_action = 'approve' THEN
        IF req.plan NOT IN ('pro','premium') THEN RAISE EXCEPTION 'invalid plan'; END IF;
        PERFORM public.set_subscription(req.user_id, req.plan, NULL);
    END IF;
    UPDATE public.pending_upgrades
    SET status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
        updated_at = now()
    WHERE id = p_id AND status = 'pending' RETURNING * INTO STRICT req;
    RETURN jsonb_build_object('user_id',req.user_id,'status',req.status,'plan',req.plan,
        'user_email',req.user_email,'user_name',req.user_name);
END $$;

REVOKE ALL ON FUNCTION public.replace_portfolio(text,jsonb), public.set_subscription(text,text,timestamptz),
    public.review_upgrade(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_portfolio(text,jsonb), public.set_subscription(text,text,timestamptz),
    public.review_upgrade(uuid,text) TO service_role;

-- Recheck expiry under lock so a stale read cannot undo a concurrent approval.
CREATE OR REPLACE FUNCTION public.expire_subscription(p_user_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    PERFORM 1 FROM public.user_subscriptions
    WHERE user_id = p_user_id AND expires_at <= now() AND tier <> 'free' FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    RETURN public.set_subscription(p_user_id, 'free', NULL);
END $$;
REVOKE ALL ON FUNCTION public.expire_subscription(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_subscription(text) TO service_role;
