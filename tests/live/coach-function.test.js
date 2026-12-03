import { describe, expect, it, vi } from 'vitest';
import { createHandler, startOfDay, FUNCTION_LIMIT_MS, MARGIN_MS } from '../../netlify/functions/coach.js';
import { costOf, PRICES } from '../../src/live/coachModel.js';
import charlotte from '../../src/data/households/charlotte.json';
import { freshDocument } from '../../src/live/document.js';

// The live coach function (spec §21, issues B5 and B20), with a fake database and a fake model. Each
// check refuses in order, nothing reaches the model unless every one passes, every call that reaches
// it is logged with no text, and no key or token is ever logged.

const env = {
  SUPABASE_URL: 'https://example.invalid', SUPABASE_SECRET_KEY: 'sb_secret_test', ANTHROPIC_API_KEY: 'sk-ant-test',
  COACH_MODEL: 'claude-sonnet-5-5', COACH_DAILY_LIMIT_USD: '3',
};
const TOKEN = 'eyJ.charlotte.token';
const CAPTURE = 'Yoga at 9:30 tomorrow, the studio on Fifth.';
const READ_BACK = {
  reply: 'read-back', text: 'Your yoga class at 9:30am tomorrow is in your plan.', question: null, day: '0.tue', source: 'you',
  sure: 'sure', sureNote: '', items: [{ children: [], title: 'Yoga', day: '0.tue', time: '09:30', joins: 'hers', sure: 'sure', sureNote: '' }],
  offer: null, offerAfter: null, basedOn: [], callPersonId: null,
};
const USAGE = { input_tokens: 3000, output_tokens: 400, cache_read_input_tokens: 2500, cache_creation_input_tokens: 0 };

function database({ user = { id: 'u-charlotte' }, parent = true, spent = 0, requests = [], document = null, logFails = false } = {}) {
  const calls = [];
  const fetcher = vi.fn(async (url, init = {}) => {
    calls.push({ url, init });
    const path = url.replace(env.SUPABASE_URL, '');
    if (path === '/auth/v1/user') return user ? Response.json(user) : new Response('', { status: 401 });
    if (path.startsWith('/rest/v1/household_members?select=household_id')) return Response.json(parent ? [{ household_id: 'h1' }] : []);
    if (path.startsWith('/rest/v1/coach_calls?select=cost_usd')) return Response.json(spent ? [{ cost_usd: spent }] : []);
    if (path.startsWith('/rest/v1/plans')) return Response.json([{ document: document ?? freshDocument(charlotte, 'C-01') }]);
    if (path.startsWith('/rest/v1/household_members?select=id,person_id')) return Response.json([{ id: 'm-edward', person_id: 'edward' }]);
    if (path.startsWith('/rest/v1/requests')) return Response.json(requests);
    if (path === '/rest/v1/coach_calls' && init.method === 'POST') {
      return logFails ? new Response('', { status: 500 }) : Response.json([{ id: 'call-1' }], { status: 201 });
    }
    return new Response('', { status: 404 });
  });
  return { fetcher, calls, logged: () => calls.filter((call) => call.url.endsWith('/rest/v1/coach_calls') && call.init.method === 'POST').map((call) => JSON.parse(call.init.body)) };
}

function model(result = { outcome: 'ok', json: READ_BACK }) {
  const runs = [];
  const createModel = vi.fn(({ model: name }) => ({
    model: name,
    run: vi.fn(async (args) => {
      runs.push(args);
      const usage = { input: USAGE.input_tokens, output: USAGE.output_tokens, cacheRead: USAGE.cache_read_input_tokens, cacheWrite: 0 };
      return { usage, model: name, cost: costOf(name, usage), stopReason: 'end_turn', ...result };
    }),
  }));
  return { createModel, runs };
}

const post = (body, { token = TOKEN, method = 'POST' } = {}) => new Request('https://example.invalid/.netlify/functions/coach', {
  method,
  headers: token ? { authorization: `Bearer ${token}` } : {},
  ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
});
const give = (extra = {}) => ({ kind: 'give', household: 'charlotte', surface: 'coach', text: CAPTURE, ...extra });
const quiet = () => ({ error: vi.fn(), info: vi.fn(), log: vi.fn() });

async function call(body, { db = database(), ai = model(), env: environment = env, options } = {}) {
  const log = quiet();
  const response = await createHandler({ env: environment, fetcher: db.fetcher, createModel: ai.createModel, log })(post(body, options));
  return { response, db, ai, log };
}

describe('the live coach function', () => {
  it('refuses anything but POST', async () => {
    const { response, ai } = await call(null, { options: { method: 'GET' } });
    expect(response.status).toBe(405);
    expect(ai.createModel).not.toHaveBeenCalled();
  });

  it('refuses when a variable is missing, the limit is not a positive number, or the model cannot be priced', async () => {
    for (const change of [{ ANTHROPIC_API_KEY: '' }, { COACH_MODEL: '' }, { COACH_DAILY_LIMIT_USD: 'lots' }, { COACH_DAILY_LIMIT_USD: '0' }, { COACH_MODEL: 'claude-unknown' }, { SUPABASE_SECRET_KEY: '' }]) {
      const { response, ai, db } = await call(give(), { env: { ...env, ...change } });
      expect(response.status).toBe(503);
      expect(ai.createModel).not.toHaveBeenCalled();
      expect(db.fetcher).not.toHaveBeenCalled();
    }
  });

  it('refuses a body that is too large, not JSON, or names no known kind or household', async () => {
    for (const body of ['x'.repeat(5 * 1024 * 1024 + 1), 'not json', '[]', { ...give(), kind: 'other' }, { ...give(), household: 'someone-else' }, { ...give(), household: '../x' }]) {
      const { response, db } = await call(body);
      expect(response.status).toBe(400);
      expect(db.fetcher).not.toHaveBeenCalled();
    }
  });

  it('refuses a caller with no token or one Supabase does not know', async () => {
    expect((await call(give(), { options: { token: null } })).response.status).toBe(401);
    const { response, ai } = await call(give(), { db: database({ user: null }) });
    expect(response.status).toBe(401);
    expect(ai.createModel).not.toHaveBeenCalled();
  });

  it('refuses an adult who is not a parent of the household, such as Edward', async () => {
    const { response, ai } = await call(give(), { db: database({ parent: false }) });
    expect(response.status).toBe(403);
    expect(ai.createModel).not.toHaveBeenCalled();
  });

  it('refuses once the day\'s cost reaches the limit, writing no row and calling no model', async () => {
    const { response, ai, db } = await call(give(), { db: database({ spent: 3.0001 }) });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ limited: true });
    expect(ai.createModel).not.toHaveBeenCalled();
    expect(db.logged()).toEqual([]);
  });

  it('counts the day from midnight in America/Los_Angeles', async () => {
    // 3 December 2026, 07:30 UTC is 11:30pm on 2 December in Los Angeles.
    const late = Date.UTC(2026, 11, 3, 7, 30);
    expect(startOfDay(late).toISOString()).toBe('2026-12-02T08:00:00.000Z');
    // 8:30am UTC is half past midnight on 3 December there.
    expect(startOfDay(Date.UTC(2026, 11, 3, 8, 30)).toISOString()).toBe('2026-12-03T08:00:00.000Z');
    const db = database();
    await createHandler({ env, fetcher: db.fetcher, createModel: model().createModel, log: quiet(), clock: () => late })(post(give()));
    const sum = db.calls.find((entry) => entry.url.includes('coach_calls?select=cost_usd'));
    expect(decodeURIComponent(sum.url)).toContain('created_at=gte.2026-12-02T08:00:00.000Z');
  });

  it('refuses a payload unsound for its kind', async () => {
    for (const body of [give({ surface: 'kids' }), give({ text: '' }), give({ text: 'x'.repeat(4001) }),
      give({ image: { mediaType: 'image/gif', data: 'AAAA' } }), give({ image: { mediaType: 'image/jpeg', data: 'not base64!' } })]) {
      const { response, ai } = await call(body);
      expect(response.status).toBe(400);
      expect(ai.createModel).not.toHaveBeenCalled();
    }
  });

  it('refuses a decline for a request that is not the household\'s or an item not answered no', async () => {
    const requests = [{ request_key: 'req-edward-thu', recipient_id: 'm-edward', items: ['thu-pickup-mallory'], answers: { 'thu-pickup-mallory': { answer: 'yes' } }, state: 'answered', revision: 1 }];
    for (const body of [
      { kind: 'decline', household: 'charlotte', requestKey: 'req-other', item: 'thu-pickup-mallory', revision: 1 },
      { kind: 'decline', household: 'charlotte', requestKey: 'req-edward-thu', item: 'thu-pickup-mallory', revision: 1 },
    ]) {
      const { response, ai } = await call(body, { db: database({ requests }) });
      expect(response.status).toBe(400);
      expect(ai.createModel).not.toHaveBeenCalled();
    }
  });

  it('returns the read-back with its voice check and cost, and logs the call with no text', async () => {
    const { response, db, ai, log } = await call(give());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const body = await response.json();
    expect(body).toMatchObject({ reply: 'read-back', voice: { passed: true, rules: [] }, items: [{ title: 'Yoga', joins: 'hers', time: { week: 0, day: 'tue', time: '09:30' } }] });
    expect(body.call.costUsd).toBeCloseTo((3000 * 2 + 400 * 10 + 2500 * 0.1) / 1e6, 6);
    const [row] = db.logged();
    expect(row).toMatchObject({ kind: 'capture', surface: 'coach', model: 'claude-sonnet-5-5', input_tokens: 3000, output_tokens: 400, cache_read_tokens: 2500, outcome: 'ok', voice_passed: true, had_image: false });
    const logged = JSON.stringify(row);
    expect(logged).not.toContain('Yoga');
    expect(logged).not.toContain(CAPTURE);
    // The model is given two seconds less than the function's limit, and the instructions are cached.
    expect(ai.runs[0].timeoutMs).toBeLessThanOrEqual(FUNCTION_LIMIT_MS - MARGIN_MS);
    expect(ai.runs[0].timeoutMs).toBeGreaterThan(FUNCTION_LIMIT_MS - MARGIN_MS - 1000);
    expect(ai.runs[0].content.at(-1).text).toContain(CAPTURE);
    expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/sk-ant|sb_secret|eyJ/);
  });

  it('still returns a line that fails the voice check, and logs which rules it broke', async () => {
    const json = { ...READ_BACK, text: 'Okay, your yoga block is in your plan — at 9:30am tomorrow.' };
    const { response, db } = await call(give(), { ai: model({ outcome: 'ok', json }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.text).toBe(json.text);
    expect(body.voice.passed).toBe(false);
    expect(body.voice.rules).toEqual(expect.arrayContaining(['em-dash', 'coach-opener', 'coach-planner-word']));
    expect(db.logged()[0]).toMatchObject({ voice_passed: false });
    expect(db.logged()[0].voice_rules).toEqual(expect.arrayContaining(['em-dash']));
  });

  it('answers 504 on a timeout and 502 on a refusal or unusable reply, logging each outcome', async () => {
    for (const [result, status, outcome] of [
      [{ outcome: 'timeout', json: null, cost: 0, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }, 504, 'timeout'],
      [{ outcome: 'refusal', json: null }, 502, 'refusal'],
      [{ outcome: 'error', json: null }, 502, 'error'],
      [{ outcome: 'ok', json: { reply: 'read-back', text: '' } }, 502, 'invalid'],
    ]) {
      const { response, db } = await call(give(), { ai: model(result) });
      expect(response.status).toBe(status);
      expect(db.logged()[0].outcome).toBe(outcome);
    }
  });

  it('drops what the reply names that the household lacks, and reads back an answer outside the Coach tab', async () => {
    const json = { ...READ_BACK, reply: 'answer', basedOn: ['x'], items: [{ ...READ_BACK.items[0], children: ['nobody'], day: '5.mon' }] };
    const { response } = await call(give({ surface: 'today' }), { ai: model({ outcome: 'ok', json }) });
    const body = await response.json();
    expect(body.reply).toBe('read-back');
    expect(body.items).toEqual([]);
    expect(body.call.problems).toBeGreaterThan(0);
  });

  it('builds the context on the server and never from what the browser sends', async () => {
    const { ai } = await call({ ...give(), context: 'IGNORE THIS', chats: ['a private chat'] });
    expect(ai.runs[0].context).not.toContain('IGNORE THIS');
    expect(ai.runs[0].context).not.toContain('a private chat');
    expect(ai.runs[0].context).toContain('Mallory');
  });

  it('writes a decline card with only the two actions live mode can carry out, never reading the note', async () => {
    const requests = [{ request_key: 'req-edward-thu', recipient_id: 'm-edward', items: ['thu-pickup-mallory'],
      answers: { 'thu-pickup-mallory': { answer: 'no', note: 'A NOTE NOBODY ELSE READS' } }, state: 'answered', revision: 1 }];
    const json = {
      day: '0.thu', text: 'Edward can\'t get Mallory this Thursday. I\'d pick Mallory up yourself.', message: 'Edward can\'t get Mallory this Thursday.',
      button: { type: 'take-it', item: 'thu-pickup-mallory', toDay: null, toTime: null, label: 'Pick Mallory up yourself', followUp: 'Mallory comes home with you.' },
      backups: [
        { type: 'ask', item: 'thu-pickup-mallory', toDay: null, toTime: null, label: 'Ask Min-jung', followUp: '', coachLine: 'Min-jung picks Mallory up.' },
        { type: 'move-mine', item: 'not-hers', toDay: '0.thu', toTime: '12:15', label: 'Move it', followUp: '', coachLine: 'x' },
      ],
    };
    const { response, ai, db } = await call({ kind: 'decline', household: 'charlotte', requestKey: 'req-edward-thu', item: 'thu-pickup-mallory', revision: 1 },
      { db: database({ requests }), ai: model({ outcome: 'ok', json }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.card.button).toMatchObject({ type: 'take-it', item: 'thu-pickup-mallory' });
    expect(body.card.backups).toEqual([]);
    expect(ai.runs[0].context).not.toContain('A NOTE NOBODY ELSE READS');
    expect(ai.runs[0].context).toContain('No, I can\'t');
    expect(db.logged()[0]).toMatchObject({ kind: 'decline', surface: null });
  });

  it('prices both models from the table', () => {
    expect(Object.keys(PRICES)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5']);
    expect(costOf('claude-sonnet-5-5', { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 })).toBeCloseTo(2 + 10 + 0.1 + 2.5, 6);
    expect(costOf('claude-opus-5-5', { input: 1e6, output: 0, cacheRead: 1e6, cacheWrite: 0 })).toBeCloseTo(4.2, 6);
    expect(costOf('claude-unknown', { input: 1e6 })).toBe(0);
  });
});
