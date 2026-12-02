import { describe, expect, it, vi } from 'vitest';
import { SIGN_IN_PATH, TEST_ACCOUNTS, createAuth } from '../../src/live/auth.js';

// Signing in to live mode with the sign-in function and the Supabase client both faked (spec §21,
// issue B3). Nothing reaches the network.

function fakes({ status = 200, tokens = { access_token: 'a', refresh_token: 'r' }, sessionError = null } = {}) {
  const fetcher = vi.fn(async () => ({ ok: status < 400, status, json: async () => tokens }));
  const client = { auth: { setSession: vi.fn(async () => ({ error: sessionError })), signOut: vi.fn(async () => ({})) } };
  return { fetcher, client };
}

describe('signing in to live mode', () => {
  it('names one account for each button fixtures section 4 gives', () => {
    expect(TEST_ACCOUNTS).toEqual([{ id: 'charlotte', name: 'Charlotte' }, { id: 'edward', name: 'Edward' }]);
  });

  it('asks the function for the tapped account, sets the session and tells listeners', async () => {
    const { fetcher, client } = fakes();
    const auth = createAuth({ fetcher, client });
    const heard = [];
    auth.onAccount((account) => heard.push(account?.id ?? null));
    await auth.signIn('edward');
    expect(fetcher).toHaveBeenCalledWith(SIGN_IN_PATH, expect.objectContaining({ method: 'POST', body: JSON.stringify({ account: 'edward' }) }));
    expect(client.auth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' });
    expect(auth.account()).toEqual({ id: 'edward', name: 'Edward' });
    expect(heard).toEqual(['edward']);
  });

  it('leaves no one signed in when the function or Supabase refuses', async () => {
    for (const setup of [{ status: 503 }, { tokens: {} }, { sessionError: new Error('bad token') }]) {
      const { fetcher, client } = fakes(setup);
      const auth = createAuth({ fetcher, client });
      await expect(auth.signIn('charlotte')).rejects.toThrow();
      expect(auth.account()).toBe(null);
    }
    const { fetcher, client } = fakes();
    await expect(createAuth({ fetcher, client }).signIn('claire')).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('fails without the Supabase variables, before calling the function', async () => {
    const { fetcher } = fakes();
    await expect(createAuth({ fetcher, client: () => null }).signIn('charlotte')).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('signs out', async () => {
    const { fetcher, client } = fakes();
    const auth = createAuth({ fetcher, client });
    await auth.signIn('charlotte');
    await auth.signOut();
    expect(auth.account()).toBe(null);
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
