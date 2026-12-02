import { describe, expect, it, vi } from 'vitest';
import { createDatabaseTransport } from '../../src/live/database.js';
import { freshDocument } from '../../src/live/document.js';
import seed from '../../src/data/households/charlotte.json';

// The database transport with a fake Supabase client (spec §21, issue B3). The fake knows nothing
// of row-level security, which tests/policies/rls.policies.js checks against the real project. This
// file checks what the transport asks for and what it answers.

const CHARLOTTE = 'user-charlotte';
const EDWARD = 'user-edward';

function fakeClient({ user = CHARLOTTE, failOn = null } = {}) {
  const tables = {
    households: [
      { id: 'h-charlotte', seed_id: 'charlotte', seeded_moment: 'C-01' },
      { id: 'h-edward', seed_id: 'charlotte', seeded_moment: 'C-04' },
    ],
    household_members: [
      { household_id: 'h-charlotte', user_id: CHARLOTTE, role: 'parent' },
      { household_id: 'h-charlotte', user_id: EDWARD, role: 'circle' },
      { household_id: 'h-edward', user_id: EDWARD, role: 'parent' },
    ],
    plans: [],
  };
  const calls = [];
  const from = (table) => {
    const state = { table, filters: [], op: 'select', values: null, limit: Infinity };
    const matches = (row) => state.filters.every(([key, value]) => {
      if (key === 'households.seed_id') return tables.households.find((h) => h.id === row.household_id)?.seed_id === value;
      return row[key] === value;
    });
    const run = () => {
      calls.push({ table, op: state.op, filters: state.filters, values: state.values });
      if (failOn === `${table}.${state.op}`) return { data: null, error: { code: 'XX000' } };
      const rows = tables[table];
      if (state.op === 'insert') {
        const row = { ...state.values, version: 1 };
        rows.push(row);
        return { data: [row], error: null };
      }
      const hit = rows.filter(matches);
      if (state.op === 'update') {
        for (const row of hit) { Object.assign(row, state.values); if (table === 'plans') row.version += 1; }
        return { data: hit, error: null };
      }
      const data = hit.slice(0, state.limit).map((row) => (table === 'household_members'
        ? { ...row, households: tables.households.find((h) => h.id === row.household_id) }
        : row));
      return { data, error: null };
    };
    const builder = {
      select: () => builder,
      eq: (key, value) => { state.filters.push([key, value]); return builder; },
      order: () => builder,
      limit: (count) => { state.limit = count; return builder; },
      update: (values) => { state.op = 'update'; state.values = values; return builder; },
      insert: (values) => { state.op = 'insert'; state.values = values; return builder; },
      maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
      single: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    };
    return builder;
  };
  const session = user ? { access_token: `token-${user}`, user: { id: user } } : null;
  return { from, tables, calls, auth: { getSession: async () => ({ data: { session } }) } };
}

const config = () => ({ url: 'https://example.invalid', key: 'publishable' });
const transportFor = (client, fetcher) => createDatabaseTransport({ client, config, fetcher });

describe('the database transport', () => {
  it('answers 401 when no one is signed in, and 500 without the variables', async () => {
    expect((await transportFor(fakeClient({ user: null }))({ method: 'GET', householdId: 'charlotte' })).status).toBe(401);
    expect((await createDatabaseTransport({ client: () => null, config })({ method: 'GET', householdId: 'charlotte' })).status).toBe(500);
    expect((await createDatabaseTransport({ client: fakeClient(), config: () => null })({ method: 'GET', householdId: 'charlotte' })).status).toBe(500);
  });

  it('opens the household where the adult is a parent, never one where they are in the circle', async () => {
    const client = fakeClient({ user: EDWARD });
    const transport = transportFor(client);
    const response = await transport({ method: 'GET', householdId: 'charlotte' });
    expect(response).toEqual({ status: 404, json: { seededMoment: 'C-04' } });
    const lookup = client.calls.find((call) => call.table === 'household_members');
    expect(lookup.filters).toEqual([['user_id', EDWARD], ['role', 'parent'], ['households.seed_id', 'charlotte']]);
    expect(client.calls.find((call) => call.table === 'plans').filters).toEqual([['household_id', 'h-edward']]);
  });

  it('answers 401 for an adult who is a parent in no household for that seed', async () => {
    const client = fakeClient({ user: 'user-claire' });
    expect((await transportFor(client)({ method: 'GET', householdId: 'charlotte' })).status).toBe(401);
  });

  it('reads a sound plan, and treats a malformed one as no plan', async () => {
    const client = fakeClient();
    const document = freshDocument(seed, 'C-03');
    client.tables.plans.push({ household_id: 'h-charlotte', document, version: 7 });
    const transport = transportFor(client);
    expect(await transport({ method: 'GET', householdId: 'charlotte' })).toEqual({ status: 200, json: { document, version: 7, seededMoment: 'C-01' } });
    client.tables.plans[0].document = { ...document, momentId: 'C-99' };
    expect((await transport({ method: 'GET', householdId: 'charlotte' })).status).toBe(404);
  });

  it('seeds a moment\'s fresh state, starting the plan when there is none, and records the re-seed', async () => {
    const client = fakeClient({ user: EDWARD });
    const transport = transportFor(client);
    const first = await transport({ method: 'POST', householdId: 'charlotte', body: { action: 'seed', momentId: 'C-04' } });
    expect(first).toEqual({ status: 200, json: { document: freshDocument(seed, 'C-04'), version: 1 } });
    expect(client.tables.plans).toEqual([{ household_id: 'h-edward', document: freshDocument(seed, 'C-04'), version: 1 }]);
    const again = await transport({ method: 'POST', householdId: 'charlotte', body: { action: 'seed', momentId: 'C-01' } });
    expect(again.json.version).toBe(2);
    expect(client.tables.households.find((h) => h.id === 'h-edward')).toMatchObject({ seeded_moment: 'C-01', fixtures_version: seed.meta.fixturesVersion });
    expect(client.tables.households.find((h) => h.id === 'h-charlotte').seeded_moment).toBe('C-01');
  });

  it('refuses to seed a moment the seed has no state for', async () => {
    const client = fakeClient();
    expect((await transportFor(client)({ method: 'POST', householdId: 'charlotte', body: { action: 'seed', momentId: 'C-99' } })).status).toBe(400);
    expect(client.tables.plans).toEqual([]);
  });

  it('writes a sound document, and refuses one out of shape without writing', async () => {
    const client = fakeClient();
    client.tables.plans.push({ household_id: 'h-charlotte', document: freshDocument(seed, 'C-01'), version: 3 });
    const transport = transportFor(client);
    const document = freshDocument(seed, 'C-03');
    expect(await transport({ method: 'PUT', householdId: 'charlotte', body: { document } })).toEqual({ status: 200, json: { version: 4 } });
    expect(client.tables.plans[0].document).toEqual(document);
    expect((await transport({ method: 'PUT', householdId: 'charlotte', body: { document: { ...document, extra: 1 } } })).status).toBe(400);
    expect(client.tables.plans[0].document).toEqual(document);
  });

  it('writes as the page closes with keepalive, straight to the plans table with the adult\'s token', async () => {
    const client = fakeClient();
    const fetcher = vi.fn(async () => ({ ok: true }));
    const document = freshDocument(seed, 'C-03');
    const response = await transportFor(client, fetcher)({ method: 'PUT', householdId: 'charlotte', body: { document }, keepalive: true });
    expect(response.status).toBe(200);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://example.invalid/rest/v1/plans?household_id=eq.h-charlotte');
    expect(init).toMatchObject({ method: 'PATCH', keepalive: true, body: JSON.stringify({ document }) });
    expect(init.headers).toMatchObject({ apikey: 'publishable', authorization: `Bearer token-${CHARLOTTE}` });
  });

  it('answers 502 when the database fails, logging only the error\'s code', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await transportFor(fakeClient({ failOn: 'plans.select' }))({ method: 'GET', householdId: 'charlotte' });
    expect(response.status).toBe(502);
    expect(log).toHaveBeenCalledWith('live mode database call failed', 'XX000');
  });
});
