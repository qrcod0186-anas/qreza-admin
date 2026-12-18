-- ============================================================================
-- QREZA DEV Review Migration (DO NOT AUTO-APPLY WITHOUT DBA REVIEW)
-- Purpose:
--   1. Enforce strict RLS & revoke anon/authenticated direct access on archive tables.
--   2. Ensure expected snapshot/audit/retry columns and indexes exist safely.
--   3. Verify FK safety so deleting auth.users does not fail after archiving
--      card_activations & card_activation_attempts, while preserving qr_cards,
--      card_ownership_history, and admin_audit_logs.
--   4. Guard against reactivating deleted-account cards from user app flows.
-- ============================================================================

-- 1. Enforce strict isolation: NO direct access for anon or browser clients
ALTER TABLE IF EXISTS public.deleted_accounts_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.deleted_account_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.deleted_account_card_print_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.deleted_accounts_archive FROM anon, authenticated;
REVOKE ALL ON TABLE public.deleted_account_cards FROM anon, authenticated;
REVOKE ALL ON TABLE public.deleted_account_card_print_history FROM anon, authenticated;

-- 2. Non-destructive schema compatibility columns (safe idempotent additions)
ALTER TABLE IF EXISTS public.deleted_accounts_archive
  ADD COLUMN IF NOT EXISTS deletion_reason text,
  ADD COLUMN IF NOT EXISTS archive_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS cards_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.deleted_account_cards
  ADD COLUMN IF NOT EXISTS service_code text,
  ADD COLUMN IF NOT EXISTS service_name_ar text,
  ADD COLUMN IF NOT EXISTS service_name_en text,
  ADD COLUMN IF NOT EXISTS previous_status text,
  ADD COLUMN IF NOT EXISTS current_status text NOT NULL DEFAULT 'suspended',
  ADD COLUMN IF NOT EXISTS activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text,
  ADD COLUMN IF NOT EXISTS reissued_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reissued_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_printed_at timestamptz,
  ADD COLUMN IF NOT EXISTS activation_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS service_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ownership_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.deleted_account_card_print_history
  ADD COLUMN IF NOT EXISTS deleted_account_id uuid,
  ADD COLUMN IF NOT EXISTS card_id uuid,
  ADD COLUMN IF NOT EXISTS serial_number text,
  ADD COLUMN IF NOT EXISTS printed_by_admin_id uuid,
  ADD COLUMN IF NOT EXISTS printed_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS printed_by_name text,
  ADD COLUMN IF NOT EXISTS copies_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS action_type text NOT NULL DEFAULT 'reissue_and_print',
  ADD COLUMN IF NOT EXISTS result text NOT NULL DEFAULT 'success';

-- 3. Recommended indexes for dashboard search & join performance
CREATE UNIQUE INDEX IF NOT EXISTS uq_deleted_accounts_archive_original_user_id
  ON public.deleted_accounts_archive (original_user_id);

CREATE INDEX IF NOT EXISTS idx_deleted_accounts_archive_status
  ON public.deleted_accounts_archive (archive_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deleted_account_cards_account_id
  ON public.deleted_account_cards (deleted_account_id);

CREATE INDEX IF NOT EXISTS idx_deleted_account_cards_card_id
  ON public.deleted_account_cards (card_id);

CREATE INDEX IF NOT EXISTS idx_deleted_account_card_print_history_card_id
  ON public.deleted_account_card_print_history (deleted_account_card_id, created_at DESC);

-- 4. Guardrail: verify qr_cards.owner_id / card_ownership_history FKs do not block
--    auth.admin.deleteUser() OR require ON DELETE SET NULL review before deleting Auth.
--    Review existing FKs manually with:
--    SELECT conrelid::regclass, conname, pg_get_constraintdef(oid)
--    FROM pg_constraint
--    WHERE confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass);
--
--    If qr_cards.owner_id or card_ownership_history.user_id references auth.users(id)
--    with NO ACTION / RESTRICT, update those specific FKs to ON DELETE SET NULL so
--    qr_cards and card_ownership_history stay intact when auth.users is deleted.

-- 5. Guardrail: ensure cards archived for a deleted account cannot be reactivated
--    through standard user activation flows while linked to deleted_account_cards.
CREATE OR REPLACE FUNCTION public.prevent_deleted_card_user_reactivation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.deleted_account_cards dac
    JOIN public.deleted_accounts_archive daa ON daa.id = dac.deleted_account_id
    WHERE dac.card_id = NEW.card_id
      AND daa.archive_status IN ('cards_suspended', 'auth_deleted', 'auth_deletion_failed')
  ) THEN
    RAISE EXCEPTION 'Cannot activate a card belonging to a deleted account archive.';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_prevent_deleted_card_user_reactivation'
  ) THEN
    CREATE TRIGGER trg_prevent_deleted_card_user_reactivation
      BEFORE INSERT ON public.card_activations
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_deleted_card_user_reactivation();
  END IF;
END;
$$;
