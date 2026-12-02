import { browserClient } from './supabase.js';

// Signing in to live mode (spec §21, "Turning it on", issues B3 and B14). The debug menu asks for a
// test account's email and password, which the password manager fills, and the browser signs in to
// Supabase Auth itself with the publishable key. No Netlify function and no environment variable
// holds a password. The session stays in the browser's storage until she signs out or chooses the
// scripted demo, so choosing live mode again after a reload opens the household without asking.
//
// The account is { userId, name }, named from its own household_members row, preferring the row
// where it is a parent, since Edward is in Charlotte's circle and a parent in his own household.

// Why a sign-in failed: 'mismatch' shows the fixtures' wrong email or password line, and
// 'unreachable' shows that live mode can't reach the database.
export class SignInError extends Error {
  constructor(kind) {
    super(kind === 'mismatch' ? 'That email and password match no test account.' : 'Supabase could not be reached.');
    this.name = 'SignInError';
    this.kind = kind;
  }
}

// Supabase answers a wrong email or password with 400 and invalid_credentials. Anything else, such
// as a fetch that fails (status 0) or a 5xx, means it can't be reached.
const kindOf = (error) => (error?.code === 'invalid_credentials' || error?.status === 400 ? 'mismatch' : 'unreachable');

export function createAuth({ client = browserClient } = {}) {
  let account = null;
  const listeners = new Set();
  let watching = null;
  const set = (next) => {
    if (next === account) return;
    account = next;
    for (const listener of listeners) listener(account);
  };
  const db = () => {
    const supabase = typeof client === 'function' ? client() : client;
    // A session that Supabase ends, such as a refresh token that expired, signs her out here too.
    if (supabase && watching !== supabase) {
      watching = supabase;
      supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') set(null); });
    }
    return supabase;
  };

  // The account's name from its own membership rows. Null when it has none.
  const accountFor = async (supabase, user) => {
    const { data, error } = await supabase.from('household_members').select('name, role').eq('user_id', user.id);
    if (error) throw new SignInError('unreachable');
    const row = data?.find((entry) => entry.role === 'parent') ?? data?.[0];
    return row ? { userId: user.id, name: row.name } : null;
  };

  // Signs out locally without telling listeners, for a sign-in that can't finish.
  const discard = (supabase) => supabase.auth.signOut({ scope: 'local' }).catch(() => {});

  return {
    account: () => account,
    onAccount(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Resolves to the account when a session is stored in the browser, or to null when none is.
    async restore() {
      const supabase = db();
      if (!supabase) throw new SignInError('unreachable');
      const { data, error } = await supabase.auth.getSession();
      if (error) throw new SignInError('unreachable');
      const user = data?.session?.user;
      if (!user) { set(null); return null; }
      const found = await accountFor(supabase, user);
      if (!found) { await discard(supabase); set(null); return null; }
      set(found);
      return found;
    },
    // Resolves to the account once signed in. Rejects with a SignInError, leaving no one signed in.
    async signIn(email, password) {
      const supabase = db();
      if (!supabase) throw new SignInError('unreachable');
      set(null);
      let result;
      try {
        result = await supabase.auth.signInWithPassword({ email, password });
      } catch {
        throw new SignInError('unreachable');
      }
      if (result.error || !result.data?.user) throw new SignInError(result.error ? kindOf(result.error) : 'unreachable');
      let found;
      try {
        found = await accountFor(supabase, result.data.user);
      } catch (error) {
        await discard(supabase);
        throw error;
      }
      // A real account that is no test household's adult isn't a test account.
      if (!found) { await discard(supabase); throw new SignInError('mismatch'); }
      set(found);
      return found;
    },
    // Ends the session and clears it from the browser's storage.
    async signOut() {
      set(null);
      const supabase = typeof client === 'function' ? client() : client;
      if (supabase) await discard(supabase);
    },
  };
}

export const auth = createAuth();
