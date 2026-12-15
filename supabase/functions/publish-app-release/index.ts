import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createPublishAppReleaseHandler } from './handler.ts';

const handler = createPublishAppReleaseHandler({
  getEnv: (key: string) => Deno.env.get(key),
  createUserClient: (supabaseUrl, supabaseAnonKey, authHeader) =>
    createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: authHeader,
        },
      },
    }),
});

Deno.serve(handler);
