import { createClient } from '@supabase/supabase-js';

// The browser's one Supabase client (spec §21, issue B3). It holds only the project URL and the
// publishable key, which row-level security makes safe to expose, and the signed-in adult's token.
// The session stays in the browser's localStorage until she signs out or chooses the scripted demo
// (issue B14), so every tab in one browser shares one sign-in. The client is made only once live
// mode is chosen, so the scripted demo never reads that storage or reaches the network.

let client = null;

export function supabaseConfig(env = import.meta.env) {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

// Null when the two variables are not set, which live mode shows as not reaching the database.
export function browserClient() {
  if (client) return client;
  const config = supabaseConfig();
  if (!config) return null;
  client = createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}
