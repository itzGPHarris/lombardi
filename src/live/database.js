import { householdById } from '../demo/households.js';
import { documentProblems, freshDocument, seedableMoments } from './document.js';
import { browserClient, supabaseConfig } from './supabase.js';

// Live mode's database transport (spec §21, issue B3). The browser reads and writes the signed-in
// adult's household straight from Supabase, with the publishable key and the adult's token, and
// row-level security decides what it may touch (supabase/migrations/20261202000200). There is no
// secret key anywhere in the browser.
//
// It keeps the transport contract stage 1's household function had, { method, householdId, body }
// in and { status, json } out, so the live source and its tests don't change:
//
//   GET                                { document, version, seededMoment }, or 404 with { seededMoment }
//                                      when the household has no usable plan yet
//   POST { action: 'seed', momentId }  Writes that moment's fresh state as the plan and records the
//                                      re-seed on the household, whose time the database sets, since
//                                      the browser never reads the clock. The requests she sent are
//                                      cleared beside it, by src/live/requestsDatabase.js
//   PUT { document }                   Replaces the plan, after checking its shape
//
// The household is the one where the signed-in adult is a parent and whose seed matches the
// session's household: Charlotte's for Charlotte and Edward's own for Edward. An adult who is not
// signed in, or is a parent of no such household, gets 401, which live mode shows as not reaching
// the database. A circle member's place in another household never opens its plan.

const reply = (status, json = null) => ({ status, json });

// The household where the adult is a parent and whose seed is the session's, or null.
export async function parentHousehold(supabase, userId, seedId) {
  const { data, error } = await supabase.from('household_members')
    .select('household_id, households!inner(id, seed_id, seeded_moment)')
    .eq('user_id', userId)
    .eq('role', 'parent')
    .eq('households.seed_id', seedId)
    .order('household_id')
    .limit(1);
  if (error) throw error;
  const row = data?.[0];
  return row ? { id: row.household_id, seededMoment: row.households.seeded_moment } : null;
}

export function createDatabaseTransport({
  client = browserClient,
  config = supabaseConfig,
  fetcher = (...args) => fetch(...args),
  seedFor = (householdId) => householdById(householdId).seed,
} = {}) {
  const db = () => (typeof client === 'function' ? client() : client);
  // The household found for each adult and seed, so a burst of writes doesn't look it up each time.
  const found = new Map();

  const session = async (supabase) => {
    const { data } = await supabase.auth.getSession();
    return data?.session ?? null;
  };

  const findHousehold = async (supabase, userId, householdId) => {
    const key = `${userId}:${householdId}`;
    if (found.has(key)) return found.get(key);
    const household = await parentHousehold(supabase, userId, householdId);
    if (household) found.set(key, household);
    return household;
  };

  // Writes the plan, starting it if the household has none. The database sets the version.
  const writePlan = async (supabase, householdId, document) => {
    const { data, error } = await supabase.from('plans').update({ document }).eq('household_id', householdId).select('version');
    if (error) throw error;
    if (data?.length) return data[0].version;
    const { data: inserted, error: insertError } = await supabase.from('plans')
      .insert({ household_id: householdId, document }).select('version').single();
    if (insertError) throw insertError;
    return inserted.version;
  };

  // A write as the page closes, with keepalive, so a reload straight after a tap keeps it.
  // supabase-js can't send keepalive, so this goes to PostgREST directly with the adult's token.
  const writeOnClose = async (current, household, document) => {
    const { url, key } = config();
    const response = await fetcher(`${url}/rest/v1/plans?household_id=eq.${encodeURIComponent(household.id)}`, {
      method: 'PATCH',
      headers: {
        apikey: key,
        authorization: `Bearer ${current.access_token}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({ document }),
      keepalive: true,
    });
    return reply(response.ok ? 200 : 502, {});
  };

  return async function databaseTransport({ method, householdId, body, keepalive = false }) {
    const supabase = db();
    if (!supabase || !config()) return reply(500, { error: 'The Supabase variables are not set.' });
    const seed = seedFor(householdId);
    try {
      const current = await session(supabase);
      if (!current) return reply(401, { error: 'No one is signed in.' });
      const household = await findHousehold(supabase, current.user.id, householdId);
      if (!household) return reply(401, { error: 'The account is a parent in no such household.' });

      if (method === 'GET') {
        const { data, error } = await supabase.from('plans').select('document, version').eq('household_id', household.id).maybeSingle();
        if (error) throw error;
        if (!data || documentProblems(data.document, seed).length) return reply(404, { seededMoment: household.seededMoment });
        return reply(200, { document: data.document, version: data.version, seededMoment: household.seededMoment });
      }

      if (method === 'POST' && body?.action === 'seed') {
        if (!seedableMoments(seed).includes(body.momentId)) return reply(400, { error: 'Unknown moment.' });
        const document = freshDocument(seed, body.momentId);
        const version = await writePlan(supabase, household.id, document);
        const { error } = await supabase.from('households').update({
          seeded_moment: body.momentId,
          fixtures_version: seed.meta.fixturesVersion,
        }).eq('id', household.id);
        if (error) throw error;
        household.seededMoment = body.momentId;
        return reply(200, { document, version });
      }

      if (method === 'PUT') {
        const problems = documentProblems(body?.document, seed);
        if (problems.length) return reply(400, { error: 'The document is not in its shape.', problems });
        if (keepalive) return await writeOnClose(current, household, body.document);
        const version = await writePlan(supabase, household.id, body.document);
        return reply(200, { version });
      }

      return reply(405, { error: 'Method not allowed.' });
    } catch (error) {
      // The error's code only, never its details, which can carry the document.
      console.error('live mode database call failed', error?.code ?? 'unknown');
      return reply(502, { error: 'The database could not be reached.' });
    }
  };
}

export const databaseTransport = createDatabaseTransport();
