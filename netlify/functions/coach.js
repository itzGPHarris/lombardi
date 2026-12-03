// The live coach (spec §21, issues B5 and B20). Debug only, and never on in a presented demo
// (AGENTS.md rule 15).
//
//   POST { kind: 'give', household, surface: 'today'|'coach'|'game-plan', text, image? }
//        What she typed or photographed in the capture bar. Returns a read-back, or an answer when she
//        asked a question on the Coach tab.
//   POST { kind: 'decline', household, requestKey, item, revision }
//        A "No, I can't" the moment scripts no decline for. Returns the coach card's recommendation.
//   with Authorization: Bearer <the signed-in adult's Supabase access token>
//
// Its checks, in order, stopping at the first that fails. Nothing reaches the model unless every one
// passes:
//   1. the method is POST                                                   405
//   2. its variables are set, the daily limit is a positive number, and
//      COACH_MODEL is one src/live/coachModel.js can price                    503
//   3. the body is at most 5 MB, a JSON object, with a known kind and a
//      household the prototype holds                                          400
//   4. the caller has a valid Supabase session                                401
//   5. the caller is a parent of that household                               403
//   6. the day's cost, counted from midnight in America/Los_Angeles, is
//      under COACH_DAILY_LIMIT_USD                                            429 { limited: true }
//   7. the payload is sound for its kind; for a decline, the request is this
//      household's and that item was answered no                              400
// Then it reads the household's plan document and requests with the secret key and builds the coach's
// context itself, from the seed and that document, never from anything the browser sends, so no chat,
// post or reply can reach the model (AGENTS.md rule 7). It calls the model, checks the reply, runs the
// voice check on every line, and writes one coach_calls row with the call's kind, tokens, cost, time
// taken and voice check result, never its text. It answers 200 with the reply, 504 when the model ran
// out of time, and 502 when the model failed, refused or returned something unusable.
//
// It never logs the token, the body or the reply, sends no CORS header, and nothing it returns is
// cached.

import { householdById, households } from '../../src/demo/households.js';
import { momentAt } from '../../src/demo/tabs.js';
import { freshDocument } from '../../src/live/document.js';
import { canPrice, captureContent, createCoachModel } from '../../src/live/coachModel.js';
import { DECLINE_SCHEMA, GIVE_SCHEMA, parseCoachReply, voiceOf } from '../../src/live/coach.js';
import { INSTRUCTIONS, coachContext, declineSection, movableItems } from '../../src/live/coachInstructions.js';
import { seedWithCoach } from '../../src/live/coachItems.js';

// Netlify's limit for a synchronous function: 60 seconds, which can't be changed
// (https://docs.netlify.com/build/functions/configuration/, read on 3 December 2026). The model gives up
// two seconds before it, so the 504 and its coach_calls row are written before Netlify stops the
// function. Under a ten-second limit the model would run without thinking.
export const FUNCTION_LIMIT_MS = 60_000;
export const MARGIN_MS = 2_000;
export const MAX_BODY = 5 * 1024 * 1024;
const MAX_TEXT = 4000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SURFACES = ['today', 'coach', 'game-plan'];
const SLUG = /^[a-z0-9-]{1,40}$/;
const KEY = /^[a-z0-9-]{1,80}$/;
const TIME_ZONE = 'America/Los_Angeles';

const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const reply = (status, body = null) => new Response(body === null ? '' : JSON.stringify(body), { status, headers });

// Midnight today in the time zone, as an instant, so the limit resets when the limit line's "tomorrow"
// comes for the team.
export function startOfDay(nowMs, timeZone = TIME_ZONE) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(nowMs)).map((part) => [part.type, part.value]));
  const sinceMidnight = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + (nowMs % 1000);
  return new Date(nowMs - sinceMidnight);
}

const knownHousehold = (slug) => households.some((household) => household.id === slug);

export function createHandler({
  env = process.env,
  fetcher = (...args) => fetch(...args),
  createModel = createCoachModel,
  log = console,
  clock = () => Date.now(),
} = {}) {
  const service = (path, init = {}) => fetcher(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      ...(env.SUPABASE_SECRET_KEY.startsWith('eyJ') ? { authorization: `Bearer ${env.SUPABASE_SECRET_KEY}` } : {}),
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const read = async (path) => {
    const response = await service(path);
    if (!response.ok) throw new Error(`database ${response.status}`);
    return response.json();
  };

  return async function handler(request) {
    const started = clock();
    // 1
    if (request.method !== 'POST') return reply(405);
    // 2
    const limit = Number(env.COACH_DAILY_LIMIT_USD);
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.ANTHROPIC_API_KEY || !env.COACH_MODEL
      || !Number.isFinite(limit) || limit <= 0 || !canPrice(env.COACH_MODEL)) return reply(503);
    // 3
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(400);
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400);
    if (!['give', 'decline'].includes(body.kind) || typeof body.household !== 'string' || !SLUG.test(body.household) || !knownHousehold(body.household)) return reply(400);

    try {
      // 4
      const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
      if (!token) return reply(401);
      const userResponse = await fetcher(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_SECRET_KEY, authorization: `Bearer ${token}` } });
      if (!userResponse.ok) return reply(401);
      const user = await userResponse.json();
      if (!user?.id) return reply(401);
      // 5
      const membership = await read(`/rest/v1/household_members?select=household_id,households!inner(slug)&user_id=eq.${encodeURIComponent(user.id)}&role=eq.parent&households.slug=eq.${body.household}`);
      const householdId = membership?.[0]?.household_id;
      if (!householdId) return reply(403);
      // 6
      const since = startOfDay(clock()).toISOString();
      const spent = (await read(`/rest/v1/coach_calls?select=cost_usd&created_at=gte.${encodeURIComponent(since)}`))
        .reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
      if (spent >= limit) return reply(429, { limited: true });

      // 7 and the household's state, read with the secret key.
      const { seed } = householdById(body.household);
      const plans = await read(`/rest/v1/plans?select=document&household_id=eq.${householdId}`);
      const document = plans?.[0]?.document ?? freshDocument(seed, seed.moments[0].id);
      const members = await read(`/rest/v1/household_members?select=id,person_id&household_id=eq.${householdId}`);
      const requestRows = await read(`/rest/v1/requests?select=request_key,recipient_id,items,answers,state,revision&household_id=eq.${householdId}`);
      const rows = requestRows.map((row) => ({
        request_key: row.request_key,
        personId: members.find((member) => member.id === row.recipient_id)?.person_id ?? null,
        items: row.items,
        answers: row.answers,
        state: row.state,
        revision: row.revision,
      }));
      const laid = seedWithCoach(seed, document.momentId, document.played, document.coach);
      const { now } = momentAt(laid, document.momentId, document.played);
      const at = document.at ? { ...now, time: document.at } : now;
      const ctx = {
        now: at,
        childIds: seed.children.map((child) => child.id),
        practiceIds: seed.people.filter((person) => person.contact?.kind === 'practice').map((person) => person.id),
        surface: body.surface,
      };

      let call;
      if (body.kind === 'give') {
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        const image = body.image ?? null;
        if (!SURFACES.includes(body.surface) || text.length > MAX_TEXT) return reply(400);
        if (image !== null && (typeof image !== 'object' || !IMAGE_TYPES.includes(image.mediaType) || typeof image.data !== 'string'
          || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data) || image.data.length * 0.75 > MAX_IMAGE_BYTES)) return reply(400);
        if (!text && !image) return reply(400);
        call = {
          schema: GIVE_SCHEMA,
          context: coachContext(seed, document, rows),
          content: captureContent({ text: `She gave this to the coach on ${{ today: 'Today', coach: 'the Coach tab', 'game-plan': 'the game plan' }[body.surface]}:\n\n${text}`, image }),
          hadImage: Boolean(image),
        };
      } else {
        if (!KEY.test(body.requestKey ?? '') || !KEY.test(body.item ?? '')) return reply(400);
        const row = rows.find((entry) => entry.request_key === body.requestKey);
        if (!row || row.answers?.[body.item]?.answer !== 'no') return reply(400);
        const item = seed.planItems.find((entry) => entry.id === body.item);
        ctx.declinedItem = body.item;
        ctx.itemTime = item?.time ?? at;
        ctx.movable = movableItems(seed, document).map((entry) => entry.id);
        call = {
          kind: 'decline',
          schema: DECLINE_SCHEMA,
          context: coachContext(seed, document, rows, { extra: declineSection(seed, document, rows, { itemId: body.item, personId: row.personId }) }),
          content: [{ type: 'text', text: 'Write the coach card for this decline.' }],
          hadImage: false,
        };
      }

      const model = createModel({ apiKey: env.ANTHROPIC_API_KEY, model: env.COACH_MODEL });
      const remaining = FUNCTION_LIMIT_MS - (clock() - started) - MARGIN_MS;
      const result = await model.run({
        instructions: INSTRUCTIONS,
        context: call.context,
        content: call.content,
        schema: call.schema,
        timeoutMs: Math.max(1000, remaining),
        thinking: FUNCTION_LIMIT_MS > 10_000,
      });
      const parsed = result.outcome === 'ok' ? parseCoachReply(body.kind, result.json, ctx) : { reply: null, problems: [] };
      const outcome = result.outcome === 'ok' && !parsed.reply ? 'invalid' : result.outcome;
      const kind = body.kind === 'give' ? (parsed.reply?.reply === 'answer' ? 'question' : 'capture') : 'decline';
      const voice = voiceOf(parsed.reply);
      const ms = clock() - started;
      const row = {
        household_id: householdId,
        user_id: user.id,
        kind,
        surface: body.kind === 'give' ? body.surface : null,
        model: result.model,
        input_tokens: result.usage.input,
        output_tokens: result.usage.output,
        cache_read_tokens: result.usage.cacheRead,
        cache_write_tokens: result.usage.cacheWrite,
        cost_usd: result.cost,
        duration_ms: ms,
        outcome,
        voice_passed: parsed.reply ? voice.passed : null,
        voice_rules: voice.rules,
        had_image: call.hadImage,
      };
      const logged = await service('/rest/v1/coach_calls', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify(row) });
      const id = logged.ok ? (await logged.json())?.[0]?.id ?? null : null;
      if (!logged.ok) log.error('coach: the call could not be logged', logged.status);

      if (outcome === 'timeout') return reply(504);
      if (outcome !== 'ok') return reply(502);
      return reply(200, { ...parsed.reply, voice, call: { id, costUsd: result.cost, ms, problems: parsed.problems.length } });
    } catch (error) {
      log.error('coach: the database could not be reached', error?.message?.startsWith('database') ? error.message : 'unknown');
      return reply(502);
    }
  };
}

export default createHandler();
