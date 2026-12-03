import { createHash } from 'node:crypto';

// The web page for someone without MVP (spec §9 and §21, issue B4). Debug only.
//
// The site is public, and this is the one live mode function that accepts a caller with no account
// (AGENTS.md, "Live mode"): it accepts a token instead, and exchanges an unexpired one for that one
// request and nothing else. The token sits after the # in the link, so it never reaches Netlify's
// logs or a Referer header, and the page posts it here in the body.
//
//   POST { token }                     The request the token opens
//   POST { token, answers, note }      Answers it, then returns the request as it now stands.
//                                      answers is [{ item, answer: 'yes' | 'no' }]
//
// It refuses:
//   any method but POST                                                  405
//   a body over 4 KB or one that isn't a JSON object                     400
//   a token that isn't 43 base64url characters, an unknown or altered
//   token, and an expired one, all alike, so they can't be told apart    404, with an empty body
//   an answer the database refuses: an item not on the request, an
//   answer other than yes or no, a note over 300 characters              400
//   missing variables                                                    503
//
// It hashes the token with SHA-256, because the database keeps only the hash, and calls two database
// functions only the secret key may call (supabase/migrations/20261202000400_live_requests.sql). It
// returns only what the page shows: who sent it, the heading, her text, the items, when she sent it
// and the answers. It never returns an ID, the household, the recipient or another request. It never
// logs the token, the body or an answer, and sends no CORS header, so another site can't call it from
// a browser.

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MAX_BODY = 4096;
const FIELDS = ['senderName', 'heading', 'text', 'lines', 'sent', 'answers', 'channel'];

const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
const reply = (status, body = null) => new Response(body === null ? '' : JSON.stringify(body), { status, headers });

export function createHandler({ env = process.env, fetcher = (...args) => fetch(...args), log = console } = {}) {
  const rpc = async (name, args) => {
    const response = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      // A secret key goes in apikey alone. A legacy service_role key, a JWT, also goes as the bearer.
      headers: {
        apikey: env.SUPABASE_SECRET_KEY,
        ...(env.SUPABASE_SECRET_KEY.startsWith('eyJ') ? { authorization: `Bearer ${env.SUPABASE_SECRET_KEY}` } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    let json;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { ok: response.ok, status: response.status, json };
  };

  return async function handler(request) {
    if (request.method !== 'POST') return reply(405);
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return reply(503);
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(400);
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400);
    if (typeof body.token !== 'string' || !TOKEN.test(body.token)) return reply(404);
    const hash = createHash('sha256').update(body.token).digest('hex');

    const answering = body.answers !== undefined;
    if (answering && (!Array.isArray(body.answers) || (body.note != null && typeof body.note !== 'string'))) return reply(400);

    try {
      const result = answering
        ? await rpc('answer_request_by_link', { p_token_hash: hash, p_answers: body.answers, p_note: body.note ?? null })
        : await rpc('request_for_link', { p_token_hash: hash });
      if (!result.ok) {
        // The database refused the answer (23514) or failed. Its code only, never its message.
        log.error('request-link: the database answered', result.status, result.json?.code ?? 'unknown');
        return reply(result.status >= 500 ? 502 : 400);
      }
      if (!result.json || typeof result.json !== 'object') return reply(404);
      return reply(200, Object.fromEntries(FIELDS.map((field) => [field, result.json[field] ?? null])));
    } catch {
      log.error('request-link: the database could not be reached');
      return reply(502);
    }
  };
}

export default createHandler();
