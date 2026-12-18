# QREZA `admin-list-auth-users` Edge Function

Server-side Supabase Edge Function that provides authenticated, active administrators (`users.manage` permission) with safe Auth user email and verification/sign-in timestamps (`auth.users` via `supabase.auth.admin.listUsers`).

## Security Controls

1. Validates caller JWT (`supabase.auth.getUser()`).
2. Calls `admin_get_current_access()` as the caller and enforces `is_active === true` and `users.manage` permission (or `super_admin`). Normal users receive HTTP `403`.
3. Enforces fail-closed `ALLOWED_ORIGIN` CORS checks (`403` on unknown origin, `500` when unset).
4. Keeps `SUPABASE_SERVICE_ROLE_KEY` strictly on the server; never returns secrets, tokens, or password/recovery fields.
