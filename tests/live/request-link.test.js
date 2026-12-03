import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { createHandler } from '../../netlify/functions/request-link.js';

// The function behind the web page for someone without MVP (spec §9 and §21, issue B4), with a fake
// database. It exchanges an unexpired token for that one request and nothing else, refuses everything
// else, and never logs a token. The policy run checks the real database and the deployed function.

const TOKEN = 'A'.repeat(43);
const HASH = createHash('sha256').update(TOKEN).digest('hex');
const env = { SUPABASE_URL: 'https://example.invalid', SUPABASE_SECRET_KEY: 'sb_secret_test' };
const REQUEST = {
  senderName: 'Charlotte', heading: 'Charlotte is asking you to skip Mallory\'s tutoring this Friday.', text: 'Ms. Reyes, …',
  lines: [{ item: 'fri-tutoring-mallory', label: 'Tutoring', time: { week: 0, day: 'fri', time: '15:00' }, chips: ['Mallory'] }],
  sent: { week: 0, day: 'wed', time: '13:20' }, answers: {}, channel: 'text-link',
  // Anything else the database might return never leaves the function.
  id: 'secret-id', household_id: 'h', recipient_id: 'm',
};

function database({ known = true, refuse = false } = {}) {
  const calls = [];
  const fetcher = vi.fn(async (url, init) => {
    const args = JSON.parse(init.body);
    calls.push({ url, args, headers: init.headers });
    if (refuse) return new Response(JSON.stringify({ code: '23514', message: 'details she wrote' }), { status: 400 });
    const found = known && args.p_token_hash === HASH;
    return new Response(found ? JSON.stringify(REQUEST) : 'null', { status: 200 });
  });
  return { fetcher, calls };
}

const post = (body, method = 'POST') => new Request('https://example.invalid/.netlify/functions/request-link', {
  method, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
});

describe('the request link function', () => {
  it('exchanges a valid token for that one request, and only what the page shows', async () => {
    const db = database();
    const response = await createHandler({ env, fetcher: db.fetcher })(post({ token: TOKEN }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(['answers', 'channel', 'heading', 'lines', 'senderName', 'sent', 'text']);
    expect(db.calls[0].url).toBe('https://example.invalid/rest/v1/rpc/request_for_link');
    expect(db.calls[0].args).toEqual({ p_token_hash: HASH });
    expect(db.calls[0].headers.apikey).toBe('sb_secret_test');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers through the token and returns the request as it now stands', async () => {
    const db = database();
    const answers = [{ item: 'fri-tutoring-mallory', answer: 'yes' }];
    const response = await createHandler({ env, fetcher: db.fetcher })(post({ token: TOKEN, answers, note: 'See you Tuesday.' }));
    expect(response.status).toBe(200);
    expect(db.calls[0].url).toMatch(/rpc\/answer_request_by_link$/);
    expect(db.calls[0].args).toEqual({ p_token_hash: HASH, p_answers: answers, p_note: 'See you Tuesday.' });
  });

  it('gives an unknown, altered or expired token the same empty 404', async () => {
    const altered = `B${TOKEN.slice(1)}`;
    for (const token of [altered, TOKEN]) {
      const db = database({ known: token === TOKEN ? false : true });
      const response = await createHandler({ env, fetcher: db.fetcher })(post({ token }));
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
    }
  });

  it('refuses a malformed token without asking the database', async () => {
    for (const token of ['', 'short', `${TOKEN}A`, `${TOKEN.slice(1)}=`, 42, null]) {
      const db = database();
      const response = await createHandler({ env, fetcher: db.fetcher })(post({ token }));
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
      expect(db.fetcher).not.toHaveBeenCalled();
    }
  });

  it('refuses any method but POST, a body that isn\'t a JSON object, one that is too large, and missing variables', async () => {
    const db = database();
    const handler = createHandler({ env, fetcher: db.fetcher });
    expect((await handler(post(null, 'GET'))).status).toBe(405);
    expect((await handler(post('not json'))).status).toBe(400);
    expect((await handler(post('[1]'))).status).toBe(400);
    expect((await handler(post({ token: TOKEN, pad: 'x'.repeat(5000) }))).status).toBe(400);
    expect((await handler(post({ token: TOKEN, answers: 'yes' }))).status).toBe(400);
    expect((await createHandler({ env: {}, fetcher: db.fetcher })(post({ token: TOKEN }))).status).toBe(503);
    expect(db.fetcher).not.toHaveBeenCalled();
  });

  it('passes on the database refusing an answer as 400, and logs its code, never the token or what was written', async () => {
    const log = { error: vi.fn() };
    const db = database({ refuse: true });
    const response = await createHandler({ env, fetcher: db.fetcher, log })(post({ token: TOKEN, answers: [{ item: 'other', answer: 'maybe' }], note: 'private words' }));
    expect(response.status).toBe(400);
    const logged = JSON.stringify(log.error.mock.calls);
    expect(logged).toContain('23514');
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(HASH);
    expect(logged).not.toContain('private words');
    expect(logged).not.toContain('details she wrote');
  });
});
