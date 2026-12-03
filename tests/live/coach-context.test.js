import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import charlotte from '../../src/data/households/charlotte.json';
import { freshDocument, seedableMoments } from '../../src/live/document.js';
import { INSTRUCTIONS, coachContext, declineSection } from '../../src/live/coachInstructions.js';
import { createCoachModel } from '../../src/live/coachModel.js';
import { askCoach } from '../../src/live/coachClient.js';

// What the live coach is told (spec §14 and §21; AGENTS.md rule 7), the one file that holds the
// model, and the browser's 20 seconds.

const seed = charlotte;
const strings = (value) => (typeof value === 'string' ? [value]
  : Array.isArray(value) ? value.flatMap(strings)
    : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);
// Everything the coach must never be given: every chat message, group post and reply, the text of
// every request, every earlier coach message, and every note an answer carries.
const forbidden = [
  ...strings(seed.chats.map((chat) => chat.messages)),
  ...strings(seed.groups.map((group) => group.posts)),
  ...seed.requests.map((request) => request.text),
  ...seed.conversation.map((entry) => entry.text),
  ...strings(seed.moments.flatMap((moment) => (moment.steps ?? []).map((step) => Object.values(step.set?.items ?? {}).map((item) => item.answerNote)))),
].filter((text) => typeof text === 'string' && text.length > 30);

describe('the coach context', () => {
  it('never holds a chat, a group post, a request, a reply or an earlier coach message, at any moment', () => {
    expect(forbidden.length).toBeGreaterThan(20);
    for (const momentId of seedableMoments(seed)) {
      const steps = seed.moments.find((moment) => moment.id === momentId).steps?.length ?? 0;
      for (const played of [0, steps]) {
        const context = coachContext(seed, { ...freshDocument(seed, momentId), played });
        for (const text of forbidden) expect(context, `${momentId} at step ${played}`).not.toContain(text);
      }
    }
  });

  it('holds the children, their schools and the plan', () => {
    const context = coachContext(seed, freshDocument(seed, 'C-08b'));
    for (const child of seed.children) expect(context).toContain(child.name);
    for (const school of seed.schools) expect(context).toContain(school.name);
    expect(context).toContain('Northside Pediatrics');
    expect(context).toContain('## Her plan, this week and next');
  });

  it('never gives the decline call the note that came with the answer', () => {
    const rows = [{ request_key: 'req-edward-thu', personId: 'edward', items: ['thu-pickup-mallory'], answers: { 'thu-pickup-mallory': { answer: 'no', note: 'SECRET NOTE' } } }];
    const document = freshDocument(seed, 'C-02');
    const text = coachContext(seed, document, rows, { extra: declineSection(seed, document, rows, { itemId: 'thu-pickup-mallory', personId: 'edward' }) });
    expect(text).not.toContain('SECRET NOTE');
    expect(text).toContain('No, I can\'t');
  });

  it('sets the voice rules from spec §14 in the instructions', () => {
    for (const rule of ['present tense', 'em-dash', 'window, slot, block, buffer or lane', 'calendar date', '"hers"', '"suggested"', 'custody, legal or medical']) {
      expect(INSTRUCTIONS).toContain(rule);
    }
  });
});

describe('the coach interface', () => {
  const root = new URL('../..', import.meta.url).pathname;
  const files = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (['node_modules', 'dist', '.git', 'archive', '.netlify'].includes(name)) return [];
    return statSync(path).isDirectory() ? files(path) : /\.(m?js|jsx)$/.test(name) ? [path] : [];
  });

  it('is imported only by the function and the report script, and is the only file that imports the SDK', () => {
    const sources = [...files(join(root, 'src')), ...files(join(root, 'netlify')), ...files(join(root, 'scripts'))];
    const importers = sources.filter((path) => /from\s+['"][^'"]*coachModel(\.js)?['"]/.test(readFileSync(path, 'utf8'))).map((path) => relative(root, path));
    expect(importers.sort()).toEqual(['netlify/functions/coach.js', 'scripts/coach-report.mjs']);
    const sdk = sources.filter((path) => readFileSync(path, 'utf8').includes('@anthropic-ai/sdk')).map((path) => relative(root, path));
    expect(sdk).toEqual(['src/live/coachModel.js']);
  });

  it('asks for JSON in the schema, caches the instructions, never retries and gives up at the timeout', async () => {
    const create = vi.fn(async () => ({
      model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"a":1}' }],
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 },
    }));
    const coach = createCoachModel({ model: 'claude-sonnet-5-5', client: { messages: { create } } });
    const result = await coach.run({ instructions: 'I', context: 'C', content: [{ type: 'text', text: 'T' }], schema: { type: 'object' }, timeoutMs: 58000 });
    expect(result).toMatchObject({ outcome: 'ok', json: { a: 1 }, usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 0 } });
    const [params, options] = create.mock.calls[0];
    expect(params.system[0]).toEqual({ type: 'text', text: 'I', cache_control: { type: 'ephemeral' } });
    expect(params.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema: { type: 'object' } } });
    expect(params.thinking).toBeUndefined();
    expect(options).toEqual({ timeout: 58000 });
    await coach.run({ instructions: 'I', context: 'C', content: [], schema: {}, timeoutMs: 8000, thinking: false });
    expect(create.mock.calls[1][0].thinking).toEqual({ type: 'between_tools' });
  });

  it('reports a refusal, a timeout and a reply that is not JSON as their outcomes', async () => {
    const run = (create) => createCoachModel({ model: 'claude-sonnet-5-5', client: { messages: { create } } })
      .run({ instructions: '', context: '', content: [], schema: {}, timeoutMs: 1000 });
    const usage = { input_tokens: 1, output_tokens: 1 };
    expect((await run(async () => ({ stop_reason: 'refusal', content: [], usage }))).outcome).toBe('refusal');
    expect((await run(async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'no' }], usage }))).outcome).toBe('invalid');
    expect((await run(async () => { throw new Anthropic.APIConnectionTimeoutError(); })).outcome).toBe('timeout');
    expect((await run(async () => { throw new Error('boom'); })).outcome).toBe('error');
  });
});

describe('the browser side', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: vi.fn(async (ms) => { t += ms; }), advance: (ms) => { t += ms; } };
  };

  it('holds a failure until twenty seconds from the tap, then shows it', async () => {
    const c = clock();
    const fetcher = vi.fn(async () => { c.advance(3000); return new Response('', { status: 502 }); });
    const result = await askCoach({ kind: 'give' }, { token: async () => 't', fetcher, now: c.now, sleep: c.sleep });
    expect(result).toEqual({ status: 'failed' });
    expect(c.sleep).toHaveBeenCalledWith(17000);
  });

  it('shows the limit at once, and flushes the plan before calling', async () => {
    const c = clock();
    const order = [];
    const source = { flush: vi.fn(async () => { order.push('flush'); }) };
    const fetcher = vi.fn(async (url, init) => { order.push('call'); expect(init.headers.authorization).toBe('Bearer t'); return Response.json({ limited: true }, { status: 429 }); });
    const result = await askCoach({ kind: 'give' }, { source, token: async () => 't', fetcher, now: c.now, sleep: c.sleep });
    expect(result).toEqual({ status: 'limited' });
    expect(order).toEqual(['flush', 'call']);
    expect(c.sleep).not.toHaveBeenCalled();
  });

  it('fails without a signed-in adult, and returns a reply as it comes', async () => {
    const c = clock();
    expect(await askCoach({}, { token: async () => null, fetcher: vi.fn(), now: c.now, sleep: c.sleep })).toEqual({ status: 'failed' });
    const reply = { reply: 'answer', text: 'x' };
    expect(await askCoach({}, { token: async () => 't', fetcher: async () => Response.json(reply), now: c.now, sleep: c.sleep })).toEqual({ status: 'ok', reply });
  });
});
