import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SignInError, createAuth } from '../../src/live/auth.js';

// Signing in to live mode with an email and a password, with the Supabase client faked (spec §21,
// "Turning it on", issue B14). Nothing reaches the network.

const EDWARD = { id: 'user-edward' };
const EDWARD_ROWS = [{ name: 'Edward', role: 'circle' }, { name: 'Edward', role: 'parent' }];

function fakeClient({
  signIn = async () => ({ data: { user: EDWARD, session: { user: EDWARD } }, error: null }),
  stored = null,
  rows = EDWARD_ROWS,
  rowsError = null,
} = {}) {
  let onChange = null;
  const eq = vi.fn(async () => ({ data: rows, error: rowsError }));
  return {
    eq,
    emit: (event) => onChange?.(event),
    from: vi.fn(() => ({ select: () => ({ eq }) })),
    auth: {
      signInWithPassword: vi.fn(signIn),
      getSession: vi.fn(async () => ({ data: { session: stored }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
      onAuthStateChange: vi.fn((listener) => { onChange = listener; return { data: { subscription: { unsubscribe() {} } } }; }),
    },
  };
}

describe('signing in to live mode with an email and a password', () => {
  it('signs in to Supabase in the browser and names the account from its parent row', async () => {
    const client = fakeClient();
    const auth = createAuth({ client });
    const heard = [];
    auth.onAccount((account) => heard.push(account?.name ?? null));
    await auth.signIn('edward@example.test', 'typed');
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'edward@example.test', password: 'typed' });
    expect(client.from).toHaveBeenCalledWith('household_members');
    expect(client.eq).toHaveBeenCalledWith('user_id', 'user-edward');
    expect(auth.account()).toEqual({ userId: 'user-edward', name: 'Edward' });
    expect(heard).toEqual(['Edward']);
  });

  it('calls a wrong email or password a mismatch and leaves no one signed in', async () => {
    for (const error of [{ status: 400, code: 'invalid_credentials' }, { status: 400 }]) {
      const auth = createAuth({ client: fakeClient({ signIn: async () => ({ data: { user: null, session: null }, error }) }) });
      const failure = await auth.signIn('a@example.test', 'wrong').catch((caught) => caught);
      expect(failure).toBeInstanceOf(SignInError);
      expect(failure.kind).toBe('mismatch');
      expect(auth.account()).toBe(null);
    }
  });

  it('calls a network failure or a server error unreachable', async () => {
    const setups = [
      { signIn: async () => { throw new TypeError('Failed to fetch'); } },
      { signIn: async () => ({ data: { user: null }, error: { status: 0, name: 'AuthRetryableFetchError' } }) },
      { signIn: async () => ({ data: { user: null }, error: { status: 503 } }) },
      { rowsError: { code: 'PGRST000' } },
    ];
    for (const setup of setups) {
      const auth = createAuth({ client: fakeClient(setup) });
      const failure = await auth.signIn('a@example.test', 'typed').catch((caught) => caught);
      expect(failure.kind).toBe('unreachable');
      expect(auth.account()).toBe(null);
    }
    const failure = await createAuth({ client: () => null }).signIn('a@example.test', 'typed').catch((caught) => caught);
    expect(failure.kind).toBe('unreachable');
  });

  it('signs an account that is in no test household straight back out, as a mismatch', async () => {
    const client = fakeClient({ rows: [] });
    const auth = createAuth({ client });
    const failure = await auth.signIn('stranger@example.test', 'typed').catch((caught) => caught);
    expect(failure.kind).toBe('mismatch');
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(auth.account()).toBe(null);
  });

  it('opens a session stored in the browser without the password, and finds none when there is none', async () => {
    const stored = createAuth({ client: fakeClient({ stored: { user: EDWARD } }) });
    expect(await stored.restore()).toEqual({ userId: 'user-edward', name: 'Edward' });
    expect(stored.account()).toEqual({ userId: 'user-edward', name: 'Edward' });

    const client = fakeClient();
    const empty = createAuth({ client });
    expect(await empty.restore()).toBe(null);
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('signs out when Supabase ends the session', async () => {
    const client = fakeClient();
    const auth = createAuth({ client });
    await auth.signIn('edward@example.test', 'typed');
    client.emit('TOKEN_REFRESHED');
    expect(auth.account()).not.toBe(null);
    client.emit('SIGNED_OUT');
    expect(auth.account()).toBe(null);
  });

  it('signs out and clears the session from the browser', async () => {
    const client = fakeClient();
    const auth = createAuth({ client });
    await auth.signIn('edward@example.test', 'typed');
    await auth.signOut();
    expect(auth.account()).toBe(null);
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('where passwords live', () => {
  const root = join(import.meta.dirname, '..', '..');

  it('no Netlify function reads a password', () => {
    const dir = join(root, 'netlify', 'functions');
    const files = existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((name) => /\.[cm]?[jt]s$/.test(name)) : [];
    for (const file of files) expect(readFileSync(join(dir, file), 'utf8')).not.toMatch(/PASSWORD/);
  });

  it('no variable the app or Netlify is given holds a password', () => {
    const names = readFileSync(join(root, '.env.example'), 'utf8').split('\n').filter((line) => /^[A-Z_]+=/.test(line));
    for (const line of names) expect(line).not.toMatch(/PASSWORD/);
  });
});
