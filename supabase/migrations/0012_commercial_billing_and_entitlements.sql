-- ============================================================================
-- DUO — Rise Together: Migration 0012
-- Google Play Commercial Billing, Server-Verified Entitlements & RTDN Audit
-- Strict anti-tampering RLS: clients can ONLY read their own entitlement;
-- only service_role / SECURITY DEFINER functions can create or mutate entitlements.
-- ============================================================================

-- 1. Authoritative User Entitlements (Zero client write policies!)
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro')),
  billing_cycle TEXT NOT NULL DEFAULT 'none' CHECK (billing_cycle IN ('none', 'monthly', 'annual', 'lifetime')),
  status TEXT NOT NULL DEFAULT 'free' CHECK (
    status IN ('free', 'active', 'grace_period', 'on_hold', 'expired', 'revoked', 'refunded')
  ),
  is_lifetime BOOLEAN NOT NULL DEFAULT FALSE,
  product_id TEXT,
  base_plan_id TEXT,
  order_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  auto_renewing BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'google_play' CHECK (source IN ('google_play', 'manual_grant')),
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_entitlements_status_end
  ON public.user_entitlements (status, current_period_end);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_entitlements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_select_user_entitlements" ON public.user_entitlements;
CREATE POLICY "owner_select_user_entitlements"
  ON public.user_entitlements
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
-- Strictly NO INSERT, UPDATE, or DELETE policies for authenticated/anon!

-- 2. Verified Google Play Purchase Records (service_role only — prevents token replay)
CREATE TABLE IF NOT EXISTS public.play_purchase_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purchase_token_hash TEXT NOT NULL UNIQUE,
  order_id TEXT,
  product_id TEXT NOT NULL,
  base_plan_id TEXT,
  product_type TEXT NOT NULL CHECK (product_type IN ('subs', 'inapp')),
  purchase_state TEXT NOT NULL,
  acknowledgement_state TEXT NOT NULL DEFAULT 'unacknowledged',
  expiry_time TIMESTAMPTZ,
  auto_renewing BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TIMESTAMPTZ,
  refund_reason TEXT,
  raw_verified_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_purchase_records_user_created
  ON public.play_purchase_records (user_id, created_at DESC);

ALTER TABLE public.play_purchase_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_purchase_records FORCE ROW LEVEL SECURITY;
-- Zero client policies on play_purchase_records

-- 3. Google Play Real-Time Developer Notifications (RTDN) Deduplication Log (service_role only)
CREATE TABLE IF NOT EXISTS public.play_rtdn_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id TEXT NOT NULL UNIQUE,
  notification_type INT,
  purchase_token_hash TEXT,
  subscription_id TEXT,
  event_time TIMESTAMPTZ,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.play_rtdn_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_rtdn_events FORCE ROW LEVEL SECURITY;
-- Zero client policies on play_rtdn_events

-- 4. Authoritative Effective Entitlement RPC for authenticated caller
CREATE OR REPLACE FUNCTION public.get_my_effective_entitlement_tx()
RETURNS JSONB AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.user_entitlements%ROWTYPE;
  v_effective_pro BOOLEAN := FALSE;
  v_plan_tier TEXT := 'free';
  v_status TEXT := 'free';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_row
  FROM public.user_entitlements
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'planTier', 'free',
      'billingCycle', 'none',
      'status', 'free',
      'isLifetime', FALSE,
      'productId', NULL,
      'basePlanId', NULL,
      'orderId', NULL,
      'currentPeriodStart', NULL,
      'currentPeriodEnd', NULL,
      'autoRenewing', FALSE,
      'verifiedAt', NULL,
      'limits', jsonb_build_object('maxActiveHabits', 5, 'storageBudgetMb', 50)
    );
  END IF;

  v_effective_pro :=
    (v_row.is_lifetime AND v_row.status = 'active')
    OR (
      v_row.status IN ('active', 'grace_period')
      AND v_row.current_period_end IS NOT NULL
      AND v_row.current_period_end > NOW()
    );

  IF v_effective_pro THEN
    v_plan_tier := 'pro';
    v_status := v_row.status;
  ELSE
    v_plan_tier := 'free';
    IF v_row.status IN ('active', 'grace_period') AND NOT v_row.is_lifetime THEN
      v_status := 'expired';
    ELSE
      v_status := v_row.status;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'planTier', v_plan_tier,
    'billingCycle', v_row.billing_cycle,
    'status', v_status,
    'isLifetime', (v_row.is_lifetime AND v_effective_pro),
    'productId', v_row.product_id,
    'basePlanId', v_row.base_plan_id,
    'orderId', v_row.order_id,
    'currentPeriodStart', v_row.current_period_start,
    'currentPeriodEnd', v_row.current_period_end,
    'autoRenewing', v_row.auto_renewing,
    'verifiedAt', v_row.verified_at,
    'limits', CASE
      WHEN v_plan_tier = 'pro' THEN jsonb_build_object('maxActiveHabits', 999, 'storageBudgetMb', 500)
      ELSE jsonb_build_object('maxActiveHabits', 5, 'storageBudgetMb', 50)
    END
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.get_my_effective_entitlement_tx() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_effective_entitlement_tx() TO authenticated;

-- 5. Scheduled Subscription Expiry Transition (service_role / pg_cron only)
CREATE OR REPLACE FUNCTION public.expire_stale_entitlements_tx()
RETURNS INT AS $$
DECLARE
  v_count INT := 0;
BEGIN
  UPDATE public.user_entitlements
  SET status = 'expired',
      plan_tier = 'free',
      auto_renewing = FALSE,
      updated_at = NOW()
  WHERE is_lifetime = FALSE
    AND status IN ('active', 'grace_period')
    AND current_period_end IS NOT NULL
    AND current_period_end < NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.expire_stale_entitlements_tx() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_entitlements_tx() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('duo-expire-entitlements')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'duo-expire-entitlements');

    PERFORM cron.schedule(
      'duo-expire-entitlements',
      '0 * * * *',
      $cron$SELECT public.expire_stale_entitlements_tx();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron.schedule duo-expire-entitlements skipped: %', SQLERRM;
END $$;
