import { householdById } from '../demo/households.js';
import { browserClient } from './supabase.js';

// Signing in to live mode (spec §21, "Accounts", issue B3). Each test account is one button in the
// debug menu. The account's email and password never reach the browser: the sign-in function holds
// them, signs in with the publishable key and returns the session's two tokens, which this module
// hands to the browser's Supabase client. The function answers only under netlify dev (issue B14).

export const SIGN_IN_PATH = '/.netlify/functions/sign-in';

// The test accounts, named as the household names its parent and View as names Edward, which are
// the names fixtures section 4 gives the buttons ("Sign in as Charlotte · Sign in as Edward").
const household = householdById('charlotte');
export const TEST_ACCOUNTS = [
  { id: 'charlotte', name: household.parent },
  { id: 'edward', name: household.viewAs.find((person) => person.id === 'edward').label },
];

export function createAuth({ fetcher = (...args) => fetch(...args), client = browserClient } = {}) {
  let account = null;
  const listeners = new Set();
  const set = (next) => {
    if (next === account) return;
    account = next;
    for (const listener of listeners) listener(account);
  };
  const db = () => (typeof client === 'function' ? client() : client);

  return {
    account: () => account,
    onAccount(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Resolves to the account once signed in. Rejects, leaving no one signed in, when the function
    // or Supabase refuses.
    async signIn(id) {
      const chosen = TEST_ACCOUNTS.find((entry) => entry.id === id);
      if (!chosen) throw new Error('No such test account.');
      const supabase = db();
      if (!supabase) throw new Error('The Supabase variables are not set.');
      set(null);
      const response = await fetcher(SIGN_IN_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account: chosen.id }),
      });
      const tokens = await response.json().catch(() => null);
      if (!response.ok || !tokens?.access_token || !tokens?.refresh_token) throw new Error(`status ${response.status}`);
      const { error } = await supabase.auth.setSession({ access_token: tokens.access_token, refresh_token: tokens.refresh_token });
      if (error) throw error;
      set(chosen);
      return chosen;
    },
    async signOut() {
      const wasSignedIn = account !== null;
      set(null);
      const supabase = db();
      if (wasSignedIn && supabase) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    },
  };
}

export const auth = createAuth();
