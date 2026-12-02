import { describe, expect, it, vi } from 'vitest';
import { allowed, makeHandler } from '../../netlify/functions/sign-in.js';

// The sign-in function with a fake Supabase client (spec §21, issue B3). Nothing reaches Supabase,
// and the email and password here are made up for the test.

const env = {
  NETLIFY_DEV: 'true',
  SUPABASE_URL: 'https://example.invalid',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable',
  LIVE_CHARLOTTE_EMAIL: 'charlotte@example.invalid',
  LIVE_CHARLOTTE_PASSWORD: 'charlotte-password',
  LIVE_EDWARD_EMAIL: 'edward@example.invalid',
  LIVE_EDWARD_PASSWORD: 'edward-password',
};

function fakeClient({ refuse = false } = {}) {
  const signInWithPassword = vi.fn(async ({ email }) => (refuse
    ? { data: { session: null }, error: { code: 'invalid_credentials' } }
    : { data: { session: { access_token: `access-${email}`, refresh_token: 'refresh', user: { email } } }, error: null }));
  return { auth: { signInWithPassword } };
}

const call = (handler, body, method = 'POST') => handler(new Request('http://localhost/.netlify/functions/sign-in', {
  method, body: body === undefined ? undefined : JSON.stringify(body),
}));

describe('the sign-in function', () => {
  it('answers only under netlify dev', async () => {
    expect(allowed({ NETLIFY_DEV: 'true' })).toBe(true);
    expect(allowed({})).toBe(false);
    const client = fakeClient();
    const response = await call(makeHandler({ env: { ...env, NETLIFY_DEV: undefined }, client }), { account: 'charlotte' });
    expect(response.status).toBe(503);
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('signs in only the two test accounts', async () => {
    const client = fakeClient();
    const handler = makeHandler({ env, client });
    for (const account of ['claire', 'toString', '__proto__', '', undefined]) {
      expect((await call(handler, { account })).status, String(account)).toBe(404);
    }
    expect((await call(handler, 'not json')).status).toBe(404);
    expect((await call(handler, undefined, 'GET')).status).toBe(405);
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('signs in with the tapped account\'s email and password and returns only the two tokens', async () => {
    const client = fakeClient();
    const response = await call(makeHandler({ env, client }), { account: 'edward' });
    expect(response.status).toBe(200);
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: env.LIVE_EDWARD_EMAIL, password: env.LIVE_EDWARD_PASSWORD });
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ access_token: `access-${env.LIVE_EDWARD_EMAIL}`, refresh_token: 'refresh' });
    expect(text).not.toContain(env.LIVE_EDWARD_PASSWORD);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('answers 500 when a variable is missing, and 401 when Supabase refuses', async () => {
    const client = fakeClient();
    expect((await call(makeHandler({ env: { ...env, LIVE_CHARLOTTE_PASSWORD: '' }, client }), { account: 'charlotte' })).status).toBe(500);
    expect((await call(makeHandler({ env: { ...env, VITE_SUPABASE_PUBLISHABLE_KEY: '' }, client }), { account: 'charlotte' })).status).toBe(500);
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refused = await call(makeHandler({ env, client: fakeClient({ refuse: true }) }), { account: 'charlotte' });
    expect(refused.status).toBe(401);
    expect(await refused.text()).not.toContain(env.LIVE_CHARLOTTE_EMAIL);
  });
});
