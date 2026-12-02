import { createClient } from '@supabase/supabase-js';

// Live mode's sign-in function (spec §21, "Accounts", issue B3). The debug menu has one button for
// each test account and no password field, so this function holds each account's email and
// password and signs in for the button that was tapped. It signs in with the publishable key, never
// the secret key, and returns only the session's two tokens, which the browser hands to its own
// Supabase client. From then on row-level security decides what the browser can read and write.
//
// Anyone who can reach it can sign in as a test account, so it answers only under `netlify dev` on
// the team's own machines, and 503 on the deployed site (issue B14). It reads SUPABASE_URL,
// VITE_SUPABASE_PUBLISHABLE_KEY and LIVE_<ACCOUNT>_EMAIL and LIVE_<ACCOUNT>_PASSWORD, and never logs
// or returns an email, a password or a token's contents.
//
//   POST { account: 'charlotte' | 'edward' }   { access_token, refresh_token }

export const ACCOUNTS = { charlotte: 'CHARLOTTE', edward: 'EDWARD' };

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

export function allowed(env) {
  return env.NETLIFY_DEV === 'true';
}

export function makeHandler({ env = process.env, client } = {}) {
  return async function handler(request) {
    if (!allowed(env)) return json(503, { error: 'Signing in to live mode works only under netlify dev.' });
    if (request.method !== 'POST') return json(405, { error: 'Method not allowed.' });
    const body = await request.json().catch(() => null);
    const name = Object.hasOwn(ACCOUNTS, body?.account ?? '') ? ACCOUNTS[body.account] : null;
    if (!name) return json(404, { error: 'No such test account.' });
    const email = env[`LIVE_${name}_EMAIL`];
    const password = env[`LIVE_${name}_PASSWORD`];
    if (!env.SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY || !email || !password) {
      return json(500, { error: 'The live mode sign-in variables are not set.' });
    }
    const auth = (client ?? createClient(env.SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })).auth;
    try {
      const { data, error } = await auth.signInWithPassword({ email, password });
      if (error || !data?.session) {
        console.error('live mode sign-in refused', error?.code ?? error?.status ?? 'no session');
        return json(401, { error: 'Supabase refused the test account.' });
      }
      return json(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    } catch (error) {
      console.error('live mode sign-in failed', error?.code ?? 'unknown');
      return json(502, { error: 'Supabase could not be reached.' });
    }
  };
}

export default makeHandler();
