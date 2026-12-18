# Edge Function: `admin-deleted-accounts`

Server-side admin endpoint for inspecting deleted account archives, completing failed Auth deletions, recording card reissue/print history, and executing strictly scoped data initialization without exposing archive tables to `anon` or browser direct queries.

## Required Secrets
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN`

## Actions (`POST` JSON)
- `list_archive` (admin permission required): Returns archive summary KPIs, `deleted_accounts_archive`, `deleted_account_cards` (with live `qr_cards` status & `card_ownership_history`), `deleted_account_card_print_history`, and relevant `admin_audit_logs` without raw QR tokens.
- `complete_auth_deletion` (`users.manage` required): Completes pending/failed Auth deletion for an archived user.
- `record_card_print` (`cards.manage` required): Records print/reissue history in `deleted_account_card_print_history` + `admin_audit_logs` (enforces `archive_status = 'auth_deleted'`, strips any token fields).
- `preview_data_initialization` / `execute_data_initialization` (`admins.manage` or `settings.manage` required): Allows cleaning only provably disposable `card_activation_attempts` older than 30 days while permanently protecting archive, card, ownership, and audit tables.
