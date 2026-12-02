import { createClient } from '@supabase/supabase-js';
import charlotte from '../../src/data/households/charlotte.json' with { type: 'json' };
import { documentProblems, freshDocument, seedableMoments } from '../../src/live/document.js';

// Live mode's household function (spec §21, issue B2). It reads and writes the one test household
// with the slug "charlotte", using the secret key, which bypasses row-level security, so the browser
// never holds it. It reads SUPABASE_URL and SUPABASE_SECRET_KEY and nothing else, and never logs a
// key or a document.
//
// Stage 1 has no sign-in, so this function can't check its caller as AGENTS.md and spec §21
// standing decision 5 require. Until stage 2 adds sign-in it answers only under `netlify dev` on the
// team's own machine, so the deployed site never carries an open writer. On Netlify it answers 503,
// and live mode shows that it can't reach the database.
//
//   GET                               { document, version }, or 404 when the household doesn't exist yet
//   POST { action: 'seed', momentId } Creates the household if it is missing and replaces its plan
//                                     with that moment's fresh state. The function builds the state
//                                     itself, so the browser can't seed anything else.
//   PUT { document }                  Replaces the plan, after checking its shape, moment and size

// The test households a function may touch, by the seed they come from.
const HOUSEHOLDS = { charlotte: { slug: 'charlotte', seed: charlotte } };

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

// Only under `netlify dev`, until stage 2 checks the caller.
export function allowed(env) {
  return env.NETLIFY_DEV === 'true';
}

export function makeHandler({ env = process.env, client } = {}) {
  return async function handler(request) {
    if (!allowed(env)) return json(503, { error: 'Live mode runs only under netlify dev until sign-in arrives.' });
    const url = new URL(request.url);
    const household = HOUSEHOLDS[url.searchParams.get('household')];
    if (!household) return json(404, { error: 'No such test household.' });
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return json(500, { error: 'The Supabase variables are not set.' });
    const db = client ?? createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

    const findHousehold = async () => {
      const { data, error } = await db.from('households').select('id').eq('slug', household.slug).maybeSingle();
      if (error) throw error;
      return data;
    };

    try {
      if (request.method === 'GET') {
        const row = await findHousehold();
        if (!row) return json(404, { error: 'The test household has not been seeded yet.' });
        const { data, error } = await db.from('plans').select('document, version').eq('household_id', row.id).maybeSingle();
        if (error) throw error;
        if (!data || documentProblems(data.document, household.seed).length) return json(404, { error: 'The test household has no usable plan.' });
        return json(200, { document: data.document, version: data.version });
      }

      const body = await request.json().catch(() => null);

      if (request.method === 'POST' && body?.action === 'seed') {
        if (!seedableMoments(household.seed).includes(body.momentId)) return json(400, { error: 'Unknown moment.' });
        const document = freshDocument(household.seed, body.momentId);
        const { data: row, error } = await db.from('households').upsert({
          slug: household.slug,
          seed_id: household.seed.meta.id,
          fixtures_version: household.seed.meta.fixturesVersion,
          seeded_moment: body.momentId,
          seeded_at: new Date().toISOString(),
        }, { onConflict: 'slug' }).select('id').single();
        if (error) throw error;
        const { data: plan, error: planError } = await db.from('plans')
          .upsert({ household_id: row.id, document, version: 1, updated_at: new Date().toISOString() }, { onConflict: 'household_id' })
          .select('version').single();
        if (planError) throw planError;
        return json(200, { document, version: plan.version });
      }

      if (request.method === 'PUT') {
        const problems = documentProblems(body?.document, household.seed);
        if (problems.length) return json(400, { error: 'The document is not in its shape.', problems });
        const row = await findHousehold();
        if (!row) return json(404, { error: 'The test household has not been seeded yet.' });
        const { data: current, error: readError } = await db.from('plans').select('version').eq('household_id', row.id).maybeSingle();
        if (readError) throw readError;
        // Last write wins in stage 1, because one browser writes at a time. The version goes up on
        // every write, so stage 3 (B4) can refuse a stale write when two adults write.
        const version = (current?.version ?? 0) + 1;
        const { error } = await db.from('plans')
          .upsert({ household_id: row.id, document: body.document, version, updated_at: new Date().toISOString() }, { onConflict: 'household_id' });
        if (error) throw error;
        return json(200, { version });
      }

      return json(405, { error: 'Method not allowed.' });
    } catch (error) {
      // The error's code only, never its details, which can carry the request.
      console.error('household function failed', error?.code ?? 'unknown');
      return json(502, { error: 'The database could not be reached.' });
    }
  };
}

export default makeHandler();
