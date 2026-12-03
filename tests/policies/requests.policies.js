import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';
import seed from '../../src/data/households/charlotte.json';

// Live requests' row-level security and the link exchange, tested against the real Supabase project
// (spec §9 and §21, issue B4). Run with `npm run test:policies` after applying
// supabase/migrations/20261202000400_live_requests.sql. Besides what tests/policies/rls.policies.js
// reads from the local .env, it reads SUPABASE_URL and SUPABASE_SECRET_KEY, for the two functions
// only the secret key may call, as the Netlify function calls them. With LINK_FUNCTION_URL set to a
// deployed request-link function, such as the deploy preview's, it also sends a valid, an altered and
// an expired token there. Nothing it reads from .env is printed. It deletes every request it creates,
// and their links go with them.

const env = process.env;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

function newClient(key = env.VITE_SUPABASE_PUBLISHABLE_KEY, url = env.VITE_SUPABASE_URL) {
  if (!url || !key) throw new Error('Set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL and SUPABASE_SECRET_KEY in .env.');
  return createClient(url, key, options);
}

async function signedIn(name) {
  const email = env[`LIVE_${name}_EMAIL`];
  const password = env[`LIVE_${name}_PASSWORD`];
  if (!email || !password) throw new Error(`Set LIVE_${name}_EMAIL and LIVE_${name}_PASSWORD in .env.`);
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Supabase refused the ${name} test account (${error.code ?? error.status}).`);
  return { client, userId: data.user.id };
}

const PERMISSION_DENIED = '42501';
const CHECK_VIOLATION = '23514';
const suffix = randomBytes(4).toString('hex');
const token = () => randomBytes(32).toString('base64url');
const hashOf = (value) => createHash('sha256').update(value).digest('hex');

// A request as the browser writes it, from the seed, under a key no live session uses. A request the
// seed sends only in a later step, such as req-reyes-fair, has no sent time, and the browser uses the
// send step's time (src/live/requests.js, requestRow), so this uses req-reyes-fri's time.
const fromSeed = (requestId, householdId, recipientId, senderId) => {
  const request = seed.requests.find((entry) => entry.id === requestId);
  const sent = request.sent ?? seed.requests.find((entry) => entry.id === 'req-reyes-fri').sent;
  return {
    household_id: householdId,
    sender_id: senderId,
    sender_name: 'Charlotte',
    recipient_id: recipientId,
    request_key: `test-${requestId}-${suffix}`,
    heading: request.heading,
    text: request.text,
    items: request.items.map((entry) => entry.item),
    lines: request.items.map((entry) => ({ item: entry.item, label: entry.label, time: sent, chips: [] })),
    channel: request.channel,
    sent,
  };
};

let anon;
let service;
let charlotte;
let edward;
let home;
const members = {};
const created = [];
const tokens = {};

const send = async (requestId, recipient) => {
  const { data, error } = await charlotte.client.from('requests')
    .insert(fromSeed(requestId, home, recipient, charlotte.userId)).select('id').single();
  if (error) throw error;
  created.push(data.id);
  return data.id;
};

beforeAll(async () => {
  anon = newClient();
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.');
  service = newClient(env.SUPABASE_SECRET_KEY, env.SUPABASE_URL);
  charlotte = await signedIn('CHARLOTTE');
  edward = await signedIn('EDWARD');
  const { data: households, error } = await charlotte.client.from('households').select('id, slug');
  if (error) throw error;
  home = households.find((row) => row.slug === 'charlotte')?.id;
  const { data: rows, error: rowsError } = await charlotte.client.from('household_members').select('id, person_id, role').eq('household_id', home);
  if (rowsError) throw rowsError;
  for (const row of rows) members[row.person_id] = row;
  if (!members['ms-reyes'] || !members['min-jung']) throw new Error('Apply supabase/migrations/20261202000400_live_requests.sql first.');
});

afterAll(async () => {
  if (created.length) await charlotte.client.from('requests').delete().in('id', created);
  await Promise.all([charlotte?.client.auth.signOut({ scope: 'local' }), edward?.client.auth.signOut({ scope: 'local' })]);
});

describe('live requests', () => {
  it('13. every adult has their seed person, and Min-jung is one of her people', () => {
    expect(members.charlotte.role).toBe('parent');
    expect(members.edward.role).toBe('circle');
    expect(members['min-jung'].role).toBe('people');
    expect(members['ms-reyes'].role).toBe('circle');
  });

  it('14. Charlotte writes a request once: a second Send with the same key writes nothing', async () => {
    await send('req-edward-thu', members.edward.id);
    const again = await charlotte.client.from('requests')
      .upsert(fromSeed('req-edward-thu', home, members.edward.id, charlotte.userId), { onConflict: 'household_id,request_key', ignoreDuplicates: true });
    expect(again.error).toBeNull();
    const { data } = await charlotte.client.from('requests').select('id').eq('request_key', `test-req-edward-thu-${suffix}`);
    expect(data).toHaveLength(1);
  });

  it('15. Edward answers the request sent to him, and the database sets its state and revision', async () => {
    const id = created[0];
    const answers = [{ item: 'thu-pickup-alexis-early', answer: 'yes' }, { item: 'thu-pickup-mallory', answer: 'yes' }];
    const { error } = await edward.client.rpc('answer_request', { p_request: id, p_answers: answers, p_note: null });
    expect(error).toBeNull();
    const { data } = await charlotte.client.from('requests').select('state, revision, answers').eq('id', id).single();
    expect(data.state).toBe('accepted');
    expect(data.revision).toBe(1);
    expect(data.answers['thu-pickup-mallory']).toMatchObject({ answer: 'yes', note: null, at: { day: 'mon', time: '06:40' } });
  });

  it('16. a changed answer declines the request and raises its revision', async () => {
    const id = created[0];
    const { error } = await edward.client.rpc('answer_request', { p_request: id, p_answers: [{ item: 'thu-pickup-mallory', answer: 'no' }], p_note: 'Stuck at work.' });
    expect(error).toBeNull();
    const { data } = await edward.client.from('requests').select('state, revision, answers').eq('id', id).single();
    expect(data.state).toBe('declined');
    expect(data.revision).toBe(2);
    expect(data.answers['thu-pickup-mallory'].note).toBe('Stuck at work.');
    expect(data.answers['thu-pickup-alexis-early'].answer).toBe('yes');
  });

  it('17. Charlotte can\'t answer her own request, Edward can\'t answer one sent to someone else, and no one updates a request directly', async () => {
    const own = await charlotte.client.rpc('answer_request', { p_request: created[0], p_answers: [{ item: 'thu-pickup-mallory', answer: 'yes' }] });
    expect(own.error?.code).toBe(PERMISSION_DENIED);
    const toMinJung = await send('req-min-jung-thu', members['min-jung'].id);
    const other = await edward.client.rpc('answer_request', { p_request: toMinJung, p_answers: [{ item: 'thu-pickup-mallory', answer: 'yes' }] });
    expect(other.error?.code).toBe(PERMISSION_DENIED);
    const direct = await edward.client.from('requests').update({ state: 'accepted' }).eq('id', created[0]).select('id');
    expect(direct.error?.code ?? (direct.data?.length === 0 ? 'nothing' : null)).toBeTruthy();
    const anonymous = await anon.rpc('answer_request', { p_request: created[0], p_answers: [{ item: 'thu-pickup-mallory', answer: 'yes' }] });
    expect(anonymous.error).not.toBeNull();
  });

  it('18. an answer for an item not on the request, an answer other than yes or no, and a long note are refused', async () => {
    const id = created[0];
    for (const [answers, note] of [
      [[{ item: 'fri-tutoring-mallory', answer: 'yes' }], null],
      [[{ item: 'thu-pickup-mallory', answer: 'maybe' }], null],
      [[{ item: 'thu-pickup-mallory', answer: 'yes' }, { item: 'thu-pickup-mallory', answer: 'no' }], null],
      [[], null],
      [[{ item: 'thu-pickup-mallory', answer: 'yes' }], 'x'.repeat(301)],
    ]) {
      const { error } = await edward.client.rpc('answer_request', { p_request: id, p_answers: answers, p_note: note });
      expect(error?.code).toBe(CHECK_VIOLATION);
    }
  });

  it('19. Charlotte makes a link only for her text-link request, and no one reads request_links', async () => {
    const toReyes = await send('req-reyes-fri', members['ms-reyes'].id);
    tokens.valid = token();
    expect((await charlotte.client.from('request_links').insert({ request_id: toReyes, token_hash: hashOf(tokens.valid) })).error).toBeNull();
    const forEdward = await charlotte.client.from('request_links').insert({ request_id: created[0], token_hash: hashOf(token()) });
    expect(forEdward.error?.code).toBe(PERMISSION_DENIED);
    const byEdward = await edward.client.from('request_links').insert({ request_id: toReyes, token_hash: hashOf(token()) });
    expect(byEdward.error).not.toBeNull();
    for (const client of [charlotte.client, edward.client, anon]) {
      const { data, error } = await client.from('request_links').select('*');
      expect(error?.code ?? (data?.length === 0 ? 'empty' : 'read')).not.toBe('read');
    }
  });

  it('20. only the secret key exchanges a link, and an unknown or expired one gets nothing', async () => {
    for (const client of [charlotte.client, edward.client, anon]) {
      const { error } = await client.rpc('request_for_link', { p_token_hash: hashOf(tokens.valid) });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
    const { data: found } = await service.rpc('request_for_link', { p_token_hash: hashOf(tokens.valid) });
    expect(Object.keys(found).sort()).toEqual(['answers', 'channel', 'heading', 'lines', 'senderName', 'sent', 'text']);
    expect((await service.rpc('request_for_link', { p_token_hash: hashOf(token()) })).data).toBeNull();

    // An expired link: the browser never sends an expiry, but an earlier one is allowed, so this one
    // has already run out.
    const fair = await send('req-reyes-fair', members['ms-reyes'].id);
    tokens.expired = token();
    const expired = await charlotte.client.from('request_links').insert({ request_id: fair, token_hash: hashOf(tokens.expired), expires_at: '2000-01-01T00:00:00Z' });
    expect(expired.error).toBeNull();
    expect((await service.rpc('request_for_link', { p_token_hash: hashOf(tokens.expired) })).data).toBeNull();
    const late = await service.rpc('answer_request_by_link', { p_token_hash: hashOf(tokens.expired), p_answers: [{ item: 'fri-tutoring-mallory', answer: 'yes' }] });
    expect(late.data).toBeNull();
  });

  it('21. a link answers its own request through the secret key', async () => {
    const { data, error } = await service.rpc('answer_request_by_link', {
      p_token_hash: hashOf(tokens.valid), p_answers: [{ item: 'fri-tutoring-mallory', answer: 'yes' }], p_note: null,
    });
    expect(error).toBeNull();
    expect(data.answers['fri-tutoring-mallory'].answer).toBe('yes');
  });

  it.runIf(Boolean(env.LINK_FUNCTION_URL))('22. the deployed function opens a valid token, and gives an altered or expired one an empty 404', async () => {
    const call = (value) => fetch(env.LINK_FUNCTION_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: value }) });
    const valid = await call(tokens.valid);
    expect(valid.status).toBe(200);
    expect((await valid.json()).heading).toBeTruthy();
    const flipped = `${tokens.valid[0] === 'A' ? 'B' : 'A'}${tokens.valid.slice(1)}`;
    for (const value of [flipped, tokens.expired]) {
      const response = await call(value);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
    }
  });
});
