import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createDeleteUserAccountHandler } from './handler.ts';

declare const Deno: {
  env: { get: (key: string) => string | undefined };
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
};

const handler = createDeleteUserAccountHandler({
  getEnv: (key) => Deno.env.get(key),
  createUserClient: (supabaseUrl, supabaseAnonKey, authHeader) =>
    createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  createReauthClient: (supabaseUrl, supabaseAnonKey) =>
    createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  createServiceRoleClient: (supabaseUrl, serviceRoleKey) =>
    createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }) as unknown as Parameters<typeof createDeleteUserAccountHandler>[0]['createServiceRoleClient'] extends (
      u: string,
      k: string,
    ) => infer R
      ? R
      : never,
});

Deno.serve(handler);
