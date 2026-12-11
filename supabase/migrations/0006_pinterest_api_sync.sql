-- ============================================================================
-- DUO — Rise Together: Migration 0006 — Official Pinterest API v5 Board Sync
-- ============================================================================
-- Adds optional server-side OAuth token storage and Pin attribution/dedup
-- columns so DUO can automatically retrieve Pins via Pinterest API v5
-- (GET /v5/boards & GET /v5/boards/{board_id}/pins) when configured, while
-- continuing cleanly with the official Board widget + daily cards otherwise.
-- ============================================================================

-- 1. Preserve creator attribution & prevent duplicate Pin IDs per user
ALTER TABLE public.pinterest_pins
  ADD COLUMN IF NOT EXISTS creator_attribution TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_board_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pinterest_pins_user_pin_id_unique'
  ) THEN
    ALTER TABLE public.pinterest_pins
      ADD CONSTRAINT pinterest_pins_user_pin_id_unique UNIQUE (user_id, pin_id);
  END IF;
END $$;

-- 2. Server-only Pinterest OAuth token storage (ZERO client access)
CREATE TABLE IF NOT EXISTS public.pinterest_oauth_connections (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  token_expires_at TIMESTAMPTZ NOT NULL,
  scope TEXT NOT NULL DEFAULT 'boards:read pins:read',
  synced_board_id TEXT,
  synced_board_url TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pinterest_oauth_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pinterest_oauth_connections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.pinterest_oauth_connections FROM anon, authenticated;
GRANT ALL ON public.pinterest_oauth_connections TO service_role;

DROP TRIGGER IF EXISTS trg_pinterest_oauth_updated_at ON public.pinterest_oauth_connections;
CREATE TRIGGER trg_pinterest_oauth_updated_at
  BEFORE UPDATE ON public.pinterest_oauth_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Short-lived CSRF OAuth state tokens (server-only)
CREATE TABLE IF NOT EXISTS public.pinterest_oauth_states (
  state TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pinterest_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pinterest_oauth_states FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.pinterest_oauth_states FROM anon, authenticated;
GRANT ALL ON public.pinterest_oauth_states TO service_role;
