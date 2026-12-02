import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { scriptedSource } from '../../src/live/scriptedSource.js';
import { createLiveSource } from '../../src/live/liveSource.js';
import { freshDocument, stableJson } from '../../src/live/document.js';
import seed from '../../src/data/households/charlotte.json';

// The data interface with the live source's transport replaced by a fake (spec §21, issue B2).
// Nothing here reaches the network.

function fakeTransport() {
  const calls = [];
  let stored = null;
  let failing = false;
  let hanging = false;
  const transport = vi.fn(async (call) => {
    calls.push(call);
    if (hanging) return new Promise(() => {});
    if (failing) throw new Error('offline');
    if (call.method === 'GET') return stored ? { status: 200, json: { document: stored, version: 1 } } : { status: 404, json: null };
    if (call.method === 'POST') { stored = freshDocument(seed, call.body.momentId); return { status: 200, json: { document: stored, version: 1 } }; }
    if (call.method === 'PUT') { stored = call.body.document; return { status: 200, json: { version: 2 } }; }
    return { status: 405, json: null };
  });
  return {
    transport,
    calls,
    writes: () => calls.filter((call) => call.method === 'PUT'),
    stored: () => stored,
    fail: (on = true) => { failing = on; },
    hang: (on = true) => { hanging = on; },
  };
}

const withTick = (document, row, ticked = true) => ({ ...document, today: { ...document.today, ticks: { ...document.today.ticks, [row]: ticked } } });

describe('the scripted source', () => {
  it('starts from the seed and saves nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => { throw new Error('no network'); });
    expect(await scriptedSource.open('charlotte')).toBeNull();
    expect(await scriptedSource.seed('charlotte', 'C-03')).toEqual(freshDocument(seed, 'C-03'));
    scriptedSource.save('charlotte', freshDocument(seed, 'C-03'));
    scriptedSource.flush();
    expect(scriptedSource.status()).toBe('ok');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('the live source', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('opens to null when the test household has not been seeded, then seeds C-01', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    expect(await source.open('charlotte')).toBeNull();
    const document = await source.seed('charlotte', 'C-01');
    expect(document).toEqual(freshDocument(seed, 'C-01'));
    expect(fake.calls.map((call) => call.method)).toEqual(['GET', 'POST']);
    expect(fake.calls[1].body).toEqual({ action: 'seed', momentId: 'C-01' });
  });

  it('turns a burst of taps into one write holding the last state', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    let document = await source.seed('charlotte', 'C-03');
    for (let tap = 0; tap < 10; tap += 1) {
      document = withTick(document, `row-${tap}`);
      source.save('charlotte', document);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(fake.writes()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(fake.writes()).toHaveLength(1);
    expect(fake.stored()).toEqual(document);
  });

  it('does not write a state that is already written', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    const document = await source.seed('charlotte', 'C-03');
    source.save('charlotte', structuredClone(document));
    await vi.advanceTimersByTimeAsync(2000);
    expect(fake.writes()).toHaveLength(0);
    const ticked = withTick(document, 'a');
    source.save('charlotte', ticked);
    await vi.advanceTimersByTimeAsync(800);
    source.save('charlotte', structuredClone(ticked));
    await vi.advanceTimersByTimeAsync(2000);
    expect(fake.writes()).toHaveLength(1);
  });

  it('cancels a queued write when the state returns to what is written', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    const document = await source.seed('charlotte', 'C-03');
    source.save('charlotte', withTick(document, 'a'));
    source.save('charlotte', document);
    await vi.advanceTimersByTimeAsync(2000);
    expect(fake.writes()).toHaveLength(0);
  });

  it('flushes a queued write at once, with keepalive, so a reload keeps it', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    const document = withTick(await source.seed('charlotte', 'C-03'), 'a');
    source.save('charlotte', document);
    await source.flush();
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0].keepalive).toBe(true);
    expect(source.hasPending()).toBe(false);
  });

  it('knows a jump\'s fresh state is written before the answer comes back', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    const seeding = source.seed('charlotte', 'C-04');
    source.save('charlotte', freshDocument(seed, 'C-04'));
    await seeding;
    await vi.advanceTimersByTimeAsync(2000);
    expect(fake.writes()).toHaveLength(0);
  });

  it('reports the database as unreachable when a request fails, and reset clears it', async () => {
    const fake = fakeTransport();
    fake.fail();
    const source = createLiveSource({ transport: fake.transport });
    const statuses = [];
    source.onStatus((status) => statuses.push(status));
    await expect(source.open('charlotte')).rejects.toThrow();
    expect(source.status()).toBe('unreachable');
    expect(statuses).toEqual(['loading', 'unreachable']);
    source.reset();
    expect(source.status()).toBe('ok');
  });

  it('reports the database as unreachable when a request takes longer than eight seconds', async () => {
    const fake = fakeTransport();
    fake.hang();
    const source = createLiveSource({ transport: fake.transport });
    const opening = source.open('charlotte').catch((error) => error);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await opening).toBeInstanceOf(Error);
    expect(source.status()).toBe('unreachable');
  });

  it('reports a failed write without losing the session', async () => {
    const fake = fakeTransport();
    const source = createLiveSource({ transport: fake.transport });
    const document = await source.seed('charlotte', 'C-03');
    fake.fail();
    source.save('charlotte', withTick(document, 'a'));
    await vi.advanceTimersByTimeAsync(800);
    expect(source.status()).toBe('unreachable');
  });

  it('compares documents by content, not by key order', () => {
    expect(stableJson({ b: 1, a: { d: 2, c: 3 } })).toBe(stableJson({ a: { c: 3, d: 2 }, b: 1 }));
  });
});
