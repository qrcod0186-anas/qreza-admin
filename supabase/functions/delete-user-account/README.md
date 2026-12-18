# Edge Function: `delete-user-account`

Server-side staged account deletion pipeline using Supabase Auth Admin API without exposing `SUPABASE_SERVICE_ROLE_KEY` to browsers.

## Required Secrets
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN` (comma-separated allowed origins, e.g. `https://admin.qreza.com,http://localhost:3000`)

## Execution Phases
1. **Phase A (Verify & Guard)**: Validates caller Bearer JWT, verifies recent re-authentication (password, OTP, or <= 5 min `recent_reauth` confirmation), prevents deleting admin accounts (`admin_users`), and prevents concurrent or duplicate runs.
2. **Phase B (Archive)**: Reads `profiles`, Auth user metadata, `card_activations`, `qr_cards`, `services`, `car_vehicle_profiles` (including display flags), and `card_ownership_history`. Writes normalized snapshots (with zero raw QR tokens) to `deleted_accounts_archive` and `deleted_account_cards`.
3. **Phase C (Suspend & Clear Blocking FKs)**: Suspends every owned card (`status = 'suspended'`), replaces/invalidates the old QR token digest, retains `serial_number`, `qr_cards`, `card_ownership_history`, and `admin_audit_logs`, and clears FK-blocking `card_activation_attempts` / `card_activations` rows after archiving.
4. **Phase D (Auth Delete)**: Calls `auth.admin.deleteUser` and sets `archive_status = 'auth_deleted'` (or `'auth_deletion_failed'` cleanly for safe admin retry without reactivating cards).
