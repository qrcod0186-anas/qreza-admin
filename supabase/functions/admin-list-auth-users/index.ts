import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createAdminListAuthUsersHandler } from './handler.ts';

declare const Deno: {
  env: { get: (key: string) => string | undefined };
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
};

const handler = createAdminListAuthUsersHandler({
  getEnv: (key) => Deno.env.get(key),
  createUserClient: (supabaseUrl, supabaseAnonKey, authHeader) =>
    createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  createServiceRoleClient: (supabaseUrl, serviceRoleKey) =>
    createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
});

Deno.serve(handler);
