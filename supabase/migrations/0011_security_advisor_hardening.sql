-- ============================================================================
-- DUO — Rise Together: Migration 0011 — Supabase Security Advisor Hardening
-- Fixes mutable search_path on helper functions and revokes direct anon/auth
-- EXECUTE privileges on trigger-only SECURITY DEFINER functions.
-- ============================================================================

ALTER FUNCTION public.enforce_duo_room_max_two() SET search_path = public;
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.compute_level_from_xp(INT) SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_verified_recovery_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_sync_duo_card_fn() FROM PUBLIC, anon, authenticated;
