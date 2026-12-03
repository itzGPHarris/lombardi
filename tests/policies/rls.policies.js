import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { documentProblems, freshDocument } from '../../src/live/document.js';
import seed from '../../src/data/households/charlotte.json';

// Live mode's row-level security, tested against the real Supabase project (spec §21, issue B3).
// Each test signs in as a test account with the publishable key, exactly as the browser does, and
// asks for what that adult should and should not see. Run with `npm run test:policies` after
// applying supabase/migrations/. It needs VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and the
// test accounts' LIVE_CHARLOTTE_EMAIL, LIVE_CHARLOTTE_PASSWORD, LIVE_EDWARD_EMAIL and
// LIVE_EDWARD_PASSWORD in the local .env, read only for this run. The app never reads them, and they
// are not in .env.example or on Netlify (issue B14). It deletes every request it creates.
//
// What it writes to the project: Charlotte's plan is written back unchanged (its version goes up),
// Edward's household gets its C-04 plan if it has none, and two requests are sent and taken back.

const env = process.env;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

function newClient() {
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.');
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, options);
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

// The request to Edward in C-02, as the seed writes it.
const thursday = seed.requests.find((request) => request.id === 'req-edward-thu');
const requestTo = (householdId, recipientId, senderId) => ({
  household_id: householdId,
  sender_id: senderId,
  sender_name: 'Charlotte',
  recipient_id: recipientId,
  heading: thursday.heading,
  text: thursday.text,
  items: thursday.items.map((entry) => entry.item),
  channel: thursday.channel,
  sent: thursday.sent,
});

const PERMISSION_DENIED = '42501';
const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

let anon;
let charlotte;
let edward;
const homes = {};
const members = {};
const created = [];

beforeAll(async () => {
  anon = newClient();
  charlotte = await signedIn('CHARLOTTE');
  edward = await signedIn('EDWARD');

  const { data: hers, error: hersError } = await charlotte.client.from('households').select('id, slug');
  if (hersError) throw hersError;
  homes.charlotte = hers.find((row) => row.slug === 'charlotte')?.id;
  const { data: his, error: hisError } = await edward.client.from('households').select('id, slug, seeded_moment');
  if (hisError) throw hisError;
  homes.edward = his.find((row) => row.slug === 'edward')?.id;
  homes.edwardStart = his.find((row) => row.slug === 'edward')?.seeded_moment;
  if (!homes.charlotte || !homes.edward) throw new Error('Apply supabase/migrations/20261202000300_test_households.sql first.');

  const { data: rows, error: rowsError } = await charlotte.client.from('household_members').select('id, user_id, name, role').eq('household_id', homes.charlotte);
  if (rowsError) throw rowsError;
  members.edwardInCharlottes = rows.find((row) => row.user_id === edward.userId)?.id;
  members.claire = rows.find((row) => row.name === 'Claire')?.id;
  const { data: own } = await edward.client.from('household_members').select('id').eq('household_id', homes.edward);
  members.edwardInHis = own?.[0]?.id;

  // Charlotte's household needs a plan to read. Stage 1 left one, and this starts it at C-01 only
  // if it is missing.
  const { data: plan } = await charlotte.client.from('plans').select('household_id').eq('household_id', homes.charlotte).maybeSingle();
  if (!plan) {
    const { error } = await charlotte.client.from('plans').insert({ household_id: homes.charlotte, document: freshDocument(seed, 'C-01') });
    if (error) throw error;
  }
});

afterAll(async () => {
  if (created.length) await charlotte.client.from('requests').delete().in('id', created);
  await Promise.all([charlotte?.client.auth.signOut({ scope: 'local' }), edward?.client.auth.signOut({ scope: 'local' })]);
});

const readPlan = async (client, householdId) => {
  const { data, error } = await client.from('plans').select('document, version').eq('household_id', householdId).maybeSingle();
  if (error) throw error;
  return data;
};

describe('row-level security for live mode (B3)', () => {
  it('1. someone who is not signed in reads nothing at all', async () => {
    for (const table of ['households', 'household_members', 'plans', 'requests']) {
      const { data, error } = await anon.from(table).select('*');
      expect(data ?? [], table).toEqual([]);
      expect(error?.code, table).toBe(PERMISSION_DENIED);
    }
  });

  it('2. Charlotte reads her household and its plan in full', async () => {
    const plan = await readPlan(charlotte.client, homes.charlotte);
    expect(plan).not.toBe(null);
    expect(documentProblems(plan.document, seed)).toEqual([]);
  });

  it('3. Charlotte writes her plan, and the database moves its version on', async () => {
    const before = await readPlan(charlotte.client, homes.charlotte);
    const { data, error } = await charlotte.client.from('plans').update({ document: before.document }).eq('household_id', homes.charlotte).select('version');
    expect(error).toBe(null);
    expect(data).toEqual([{ version: before.version + 1 }]);
  });

  it('4. Charlotte cannot read Edward\'s household or its plan, or write to it', async () => {
    const { data: households } = await charlotte.client.from('households').select('slug');
    expect(households.map((row) => row.slug)).toEqual(['charlotte']);
    expect(await readPlan(charlotte.client, homes.edward)).toBe(null);
    const { data, error } = await charlotte.client.from('plans').update({ document: freshDocument(seed, 'C-01') }).eq('household_id', homes.edward).select('version');
    expect(error).toBe(null);
    expect(data).toEqual([]);
  });

  it('5. Edward belongs to two households and reads exactly those two', async () => {
    const { data, error } = await edward.client.from('households').select('slug').order('slug');
    expect(error).toBe(null);
    expect(data.map((row) => row.slug)).toEqual(['charlotte', 'edward']);
  });

  it('6. Edward cannot read Charlotte\'s plan, or write to it', async () => {
    const before = await readPlan(charlotte.client, homes.charlotte);
    expect(await readPlan(edward.client, homes.charlotte)).toBe(null);
    const { data: all } = await edward.client.from('plans').select('household_id');
    expect(all.map((row) => row.household_id)).not.toContain(homes.charlotte);
    const { data, error } = await edward.client.from('plans').update({ document: freshDocument(seed, 'C-09') }).eq('household_id', homes.charlotte).select('version');
    expect(error).toBe(null);
    expect(data).toEqual([]);
    expect((await readPlan(charlotte.client, homes.charlotte)).version).toBe(before.version);
  });

  it('7. Edward sees his own household\'s plan in full', async () => {
    // His browser may not have opened live mode yet, so the plan is written here if it is missing.
    if (!(await readPlan(edward.client, homes.edward))) {
      const { error } = await edward.client.from('plans').insert({ household_id: homes.edward, document: freshDocument(seed, 'C-04') });
      expect(error).toBe(null);
    }
    const plan = await readPlan(edward.client, homes.edward);
    expect(documentProblems(plan.document, seed)).toEqual([]);
    expect(Object.keys(plan.document).sort()).toEqual(Object.keys(freshDocument(seed, 'C-04')).sort());
    // C-04 unless his browser has since started another moment, which it records on the household.
    const { data: household } = await edward.client.from('households').select('seeded_moment').eq('id', homes.edward).single();
    expect(plan.document.momentId).toBe(household.seeded_moment);
    expect(homes.edwardStart).toBe(household.seeded_moment);
  });

  it('7b. the database refuses a plan from another seed or with a moment out of form (B16)', async () => {
    const before = await readPlan(charlotte.client, homes.charlotte);
    const wrongSeed = await charlotte.client.from('plans').update({ document: { ...before.document, seedId: 'someone-else' } }).eq('household_id', homes.charlotte);
    expect(wrongSeed.error?.code).toBe(CHECK_VIOLATION);
    const wrongMoment = await charlotte.client.from('plans').update({ document: { ...before.document, momentId: 'nope' } }).eq('household_id', homes.charlotte);
    expect(wrongMoment.error?.code).toBe(CHECK_VIOLATION);
    expect((await readPlan(charlotte.client, homes.charlotte)).version).toBe(before.version);
  });

  it('8. Edward sees only his own row in Charlotte\'s household, and every row in his own', async () => {
    const { data: inHers } = await edward.client.from('household_members').select('user_id, role').eq('household_id', homes.charlotte);
    expect(inHers).toEqual([{ user_id: edward.userId, role: 'circle' }]);
    const { data: inHis } = await edward.client.from('household_members').select('user_id, role').eq('household_id', homes.edward);
    expect(inHis).toEqual([{ user_id: edward.userId, role: 'parent' }]);
    const { data: hers } = await charlotte.client.from('household_members').select('name').eq('household_id', homes.charlotte).order('name');
    // Min-jung Park and Ms. Reyes have rows with no account since live mode stage 3 (B17, B23).
    expect(hers.map((row) => row.name)).toEqual(['Charlotte', 'Claire', 'Edward', 'Min-jung Park', 'Ms. Reyes']);
  });

  it('9. Edward reads a request Charlotte sent him, and not one she sent Claire', async () => {
    const send = async (recipient) => {
      const { data, error } = await charlotte.client.from('requests').insert(requestTo(homes.charlotte, recipient, charlotte.userId)).select('id').single();
      expect(error).toBe(null);
      created.push(data.id);
      return data.id;
    };
    const toEdward = await send(members.edwardInCharlottes);
    const toClaire = await send(members.claire);

    const { data: his } = await edward.client.from('requests').select('id, heading, text, items, state');
    const ids = his.map((row) => row.id);
    expect(ids).toContain(toEdward);
    expect(ids).not.toContain(toClaire);
    expect(his.find((row) => row.id === toEdward)).toMatchObject({ heading: thursday.heading, text: thursday.text, state: 'sent' });

    const { data: hers } = await charlotte.client.from('requests').select('id').in('id', [toEdward, toClaire]);
    expect(hers.map((row) => row.id).sort()).toEqual([toEdward, toClaire].sort());
  });

  it('10. Edward cannot send a request in Charlotte\'s household, as himself or as her', async () => {
    const asHimself = await edward.client.from('requests').insert(requestTo(homes.charlotte, members.claire, edward.userId));
    expect(asHimself.error?.code).toBe(PERMISSION_DENIED);
    const asHer = await edward.client.from('requests').insert(requestTo(homes.charlotte, members.claire, charlotte.userId));
    expect(asHer.error?.code).toBe(PERMISSION_DENIED);
  });

  it('11. a request goes only to an adult in the household it is sent from', async () => {
    const elsewhere = await charlotte.client.from('requests').insert(requestTo(homes.charlotte, members.edwardInHis, charlotte.userId));
    expect(elsewhere.error?.code).toBe(FOREIGN_KEY_VIOLATION);
    const intoHis = await charlotte.client.from('requests').insert(requestTo(homes.edward, members.edwardInHis, charlotte.userId));
    expect(intoHis.error?.code).toBe(PERMISSION_DENIED);
  });

  it('12. no one changes membership, and no one sets a request\'s answer yet', async () => {
    const join = await edward.client.from('household_members').insert({ household_id: homes.charlotte, user_id: edward.userId, name: 'Edward', role: 'parent' });
    expect(join.error?.code).toBe(PERMISSION_DENIED);
    const promote = await edward.client.from('household_members').update({ role: 'parent' }).eq('household_id', homes.charlotte);
    expect(promote.error?.code).toBe(PERMISSION_DENIED);
    const settled = await charlotte.client.from('requests').insert({ ...requestTo(homes.charlotte, members.edwardInCharlottes, charlotte.userId), state: 'accepted' });
    expect(settled.error?.code).toBe(PERMISSION_DENIED);
    const answer = await edward.client.from('requests').update({ answers: { 'thu-pickup-mallory': 'yes' } }).eq('household_id', homes.charlotte);
    expect(answer.error?.code).toBe(PERMISSION_DENIED);
  });
});
