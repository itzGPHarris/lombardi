import { describe, expect, it } from 'vitest';
import { makeHandler, allowed } from '../../netlify/functions/household.js';
import { freshDocument } from '../../src/live/document.js';
import seed from '../../src/data/households/charlotte.json';

// The household function with a fake Supabase client (spec §21, issue B2). Nothing reaches Supabase.

function fakeClient() {
  const tables = { households: [], plans: [] };
  let nextId = 1;
  const query = (table) => {
    const filters = [];
    let upserted = null;
    const rows = () => tables[table].filter((row) => filters.every(([key, value]) => row[key] === value));
    const builder = {
      select: () => builder,
      eq: (key, value) => { filters.push([key, value]); return builder; },
      upsert: (row, { onConflict }) => {
        const existing = tables[table].find((entry) => entry[onConflict] === row[onConflict]);
        if (existing) Object.assign(existing, row);
        else tables[table].push(table === 'households' ? { id: `h${nextId++}`, ...row } : { ...row });
        upserted = tables[table].find((entry) => entry[onConflict] === row[onConflict]);
        return builder;
      },
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      single: async () => ({ data: upserted, error: null }),
      then: (resolve) => resolve({ error: null }),
    };
    return builder;
  };
  return { from: query, tables };
}

const env = { NETLIFY_DEV: 'true', SUPABASE_URL: 'https://example.invalid', SUPABASE_SECRET_KEY: 'fake' };
const call = (handler, method, body, household = 'charlotte') => handler(new Request(`http://localhost/.netlify/functions/household?household=${household}`, {
  method, body: body ? JSON.stringify(body) : undefined,
}));

describe('the household function', () => {
  it('answers only under netlify dev until stage 2 checks the caller', async () => {
    expect(allowed({})).toBe(false);
    expect(allowed({ NETLIFY_DEV: 'true' })).toBe(true);
    const response = await call(makeHandler({ env: { ...env, NETLIFY_DEV: undefined }, client: fakeClient() }), 'GET');
    expect(response.status).toBe(503);
  });

  it('touches only the charlotte test household', async () => {
    const response = await call(makeHandler({ env, client: fakeClient() }), 'GET', null, 'someone-else');
    expect(response.status).toBe(404);
  });

  it('seeds, reads and writes the test household', async () => {
    const client = fakeClient();
    const handler = makeHandler({ env, client });
    expect((await call(handler, 'GET')).status).toBe(404);
    const seeded = await call(handler, 'POST', { action: 'seed', momentId: 'C-01' });
    expect(seeded.status).toBe(200);
    expect((await seeded.json()).document).toEqual(freshDocument(seed, 'C-01'));
    expect(client.tables.households[0]).toMatchObject({ slug: 'charlotte', seed_id: 'charlotte', seeded_moment: 'C-01' });

    const changed = { ...freshDocument(seed, 'C-01'), played: 2 };
    const written = await call(handler, 'PUT', { document: changed });
    expect(await written.json()).toEqual({ version: 2 });
    expect(await (await call(handler, 'GET')).json()).toEqual({ document: changed, version: 2 });

    await call(handler, 'POST', { action: 'seed', momentId: 'C-04' });
    expect((await (await call(handler, 'GET')).json()).document).toEqual(freshDocument(seed, 'C-04'));
    expect(client.tables.households).toHaveLength(1);
  });

  it('refuses an unknown moment and a document out of shape', async () => {
    const handler = makeHandler({ env, client: fakeClient() });
    expect((await call(handler, 'POST', { action: 'seed', momentId: 'C-14' })).status).toBe(400);
    await call(handler, 'POST', { action: 'seed', momentId: 'C-01' });
    expect((await call(handler, 'PUT', { document: { momentId: 'C-01' } })).status).toBe(400);
    expect((await call(handler, 'DELETE')).status).toBe(405);
  });
});
