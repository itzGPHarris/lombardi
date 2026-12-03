// Sends Charlotte's fixture captures, her two questions and the C-06 decline through the live coach,
// and writes how each reply differs from what the fixtures expect (spec §21, issue B5).
//
//   npx netlify dev:exec node scripts/coach-report.mjs [--only cap-newsletter,c08b-question] [--dry]
//
// netlify dev:exec gives it the linked site's variables, so .env is never read here. It uses the same
// instructions, context, model interface, parse and voice check as netlify/functions/coach.js, logs
// each call to coach_calls as kind "report" with no text, and stops at COACH_DAILY_LIMIT_USD like the
// function. --dry builds every call and prints its size without calling the model or the database.
//
// The report goes to "Claude outputs/live-stage-4/coach-report.md", which git ignores. It holds the
// fixtures' invented words and the coach's replies, never a key.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canPrice, captureContent, createCoachModel } from '../src/live/coachModel.js';
import { DECLINE_SCHEMA, GIVE_SCHEMA, parseCoachReply, voiceOf } from '../src/live/coach.js';
import { INSTRUCTIONS, coachContext, declineSection, movableItems } from '../src/live/coachInstructions.js';
import { freshDocument, seedableMoments } from '../src/live/document.js';
import { formatTime } from '../src/demo/calendar.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seed = JSON.parse(readFileSync(join(root, 'src/data/households/charlotte.json'), 'utf8'));
const fixtures = readFileSync(join(root, 'docs/story-fixtures.md'), 'utf8');
const OUT = join(root, 'Claude outputs/live-stage-4/coach-report.md');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const order = (time) => (time.week * 7 + DAYS.indexOf(time.day)) * 1440 + (time.time ? Number(time.time.slice(0, 2)) * 60 + Number(time.time.slice(3)) : 0);
const momentOf = (id) => seed.moments.find((moment) => moment.id === id);
const say = (time) => (time ? `${time.week}.${time.day}${time.time ? ` ${formatTime(time.time)}` : ''}` : 'no day');

// The moment a capture is read in: the first seedable moment at or after it arrived, where what it
// produced lands, read at the capture's own time. What the fixtures say it produced is taken out of
// the plan, so the coach is not shown its own answer.
// Captures that change an item already in her plan, which stays in the context as it was.
const CHANGES = new Set(['cap-lakeside-text', 'cap-jenna-whatsapp']);
function setting(at, produces = [], captureId = null) {
  const moments = seedableMoments(seed).map(momentOf);
  const moment = moments.find((entry) => order(entry.time) >= order(at)) ?? moments.at(-1);
  const hidden = new Set(CHANGES.has(captureId) ? [] : produces);
  const shown = hidden.size ? { ...seed, planItems: seed.planItems.filter((item) => !hidden.has(item.id)) } : seed;
  return { seed: shown, document: freshDocument(seed, moment.id), momentId: moment.id };
}

// The newsletter's words, as fixtures section 3 gives them in "Messages that arrive this week". The
// fixtures don't write the newsletter out in full.
function newsletterText() {
  const row = fixtures.split('\n').find((line) => line.startsWith('| Sunday, 4:10pm | Cedar Grove Elementary weekly newsletter'));
  return row.split('|')[3].trim();
}
function parentWords(captureId) {
  return seed.conversation.find((entry) => entry.from === 'parent' && entry.capture === captureId)?.text ?? null;
}
function inputOf(capture) {
  if (capture.id === 'cap-newsletter') return `Forwarded email from Cedar Grove Elementary, "Weekly newsletter":\n\n${newsletterText()}\n\nHelpful links: lunch menu, PTA calendar, library hours.`;
  if (capture.typed && capture.document) return `${capture.typed}\n\n(Her photo of ${capture.sourceName}, which reads:)\n${capture.document.join('\n')}`;
  if (capture.typed) return capture.typed;
  if (capture.text) return `${capture.author ? `${seed.people.find((person) => person.id === capture.author)?.name}: ` : ''}${capture.text}${capture.medium ? `\n\n(Shared from ${capture.sourceName}, ${capture.medium}.)` : ''}`;
  const words = parentWords(capture.id);
  if (words) return capture.entry === 'voice' ? `(Her voice note, transcribed:) ${words}` : words;
  return null;
}

// The cases: every capture whose words the fixtures write, and the two questions. The rotation
// calendar is sent as its photo, which is a placeholder whose dates don't match the fixtures (O18).
function cases() {
  const list = [];
  for (const capture of seed.captures) {
    const at = capture.received ?? null;
    if (!at) continue;
    const image = capture.original === 'asset:rotation-calendar'
      ? { mediaType: 'image/jpeg', data: readFileSync(join(root, 'src/assets/captures/rotation-calendar.jpg')).toString('base64') } : null;
    const text = inputOf(capture);
    if (!text && !image) continue;
    const surface = capture.typed ? (capture.id === 'cap-pumpkin' ? 'game-plan' : 'today') : 'coach';
    list.push({ id: capture.id, kind: 'give', surface, at: { ...at, time: at.time ?? '09:00' }, text: text ?? '', image, capture });
  }
  for (const id of ['c08-question', 'c08b-question']) {
    const entry = seed.conversation.find((message) => message.id === id);
    list.push({ id, kind: 'give', surface: 'coach', at: entry.at, text: entry.text, image: null, question: true });
  }
  list.push({ id: 'c06-decline', kind: 'decline', at: momentOf('C-06').time, requestKey: 'req-edward-thu', item: 'thu-pickup-mallory', personId: 'edward' });
  return only ? list.filter((entry) => only.includes(entry.id)) : list;
}

// What the fixtures expect from a case: the items it produced, and the coach's words for it.
function expected(entry) {
  if (entry.kind === 'decline') {
    const ref = momentOf('C-06').state?.today?.coachCard ?? momentOf('C-06').steps?.find((step) => step.show?.today?.coachCard)?.show.today.coachCard;
    const card = seed.coachCards.find((c) => c.id === ref?.id);
    return { items: [], text: card ? `${card.text}${card.button ? ` [${card.button.label}]` : ''}` : '(none found)' };
  }
  if (entry.question) {
    const answer = seed.conversation.find((message) => message.id === entry.id.replace('-question', '-answer'));
    return { items: [], text: answer?.text ?? '(none found)' };
  }
  // A capture on Today or the game plan reads back on the step that takes it in: the strip's line, or
  // the coach card the step after it shows (C-03a, C-09).
  const steps = seed.moments.flatMap((moment) => moment.steps ?? []);
  const at = steps.findIndex((step) => (step.set?.captures ?? []).includes(entry.capture.id));
  const near = at >= 0 ? steps.slice(at, at + 3) : [];
  const strip = near.map((step) => step.show?.gamePlan?.readBackStrip?.coachText).find(Boolean);
  const cards = near.map((step) => seed.coachCards.find((card) => card.id === step.show?.today?.coachCard?.id && card.reading)).filter(Boolean);
  const stepItems = near.flatMap((step) => Object.keys(step.set?.items ?? {}));
  const produced = entry.capture.produces ?? (entry.capture.typed ? [...new Set(stepItems)] : []);
  const items = produced.map((id) => seed.planItems.find((item) => item.id === id)).filter(Boolean);
  const readBack = seed.conversation.find((message) => message.id === entry.capture.readBack)
    ?? seed.conversation.find((message) => message.from === 'coach' && message.capture === entry.capture.id);
  const cardText = cards[0] && `${cards[0].text}${cards[0].button ? ` [${cards[0].button.label}]` : ''}`;
  return { items, text: readBack?.text ?? strip ?? cardText ?? '(the fixtures write no read-back for this capture)' };
}

function compareItems(want, got) {
  const lines = [];
  const key = (item) => `${(item.children ?? []).join('+')}|${item.time.week}.${item.time.day}|${item.time.time ?? ''}`;
  const unmatched = [...got];
  for (const item of want) {
    const index = unmatched.findIndex((entry) => key(entry) === key(item));
    const sameDay = unmatched.findIndex((entry) => (entry.children ?? []).join('+') === (item.children ?? []).join('+') && entry.time.week === item.time.week && entry.time.day === item.time.day);
    if (index >= 0) {
      const [match] = unmatched.splice(index, 1);
      lines.push(`- Matched: ${item.agendaText ?? item.title} (${say(item.time)}) as "${match.title}", joins ${match.joins}, ${match.sure}${match.sureNote ? ` (${match.sureNote})` : ''}`);
    } else if (sameDay >= 0) {
      const [near] = unmatched.splice(sameDay, 1);
      lines.push(`- Wrong time: ${item.agendaText ?? item.title} is ${say(item.time)}; the coach gave ${say(near.time)} as "${near.title}"`);
    } else lines.push(`- Missing: ${item.agendaText ?? item.title} (${say(item.time)}, ${(item.children ?? []).join(' and ') || 'no child'})`);
  }
  for (const item of unmatched) lines.push(`- Extra: "${item.title}" (${say(item.time)}, ${(item.children ?? []).join(' and ') || 'no child'}), joins ${item.joins}, ${item.sure}${item.sureNote ? ` (${item.sureNote})` : ''}`);
  return lines.length ? lines : ['- No items expected and none added.'];
}

async function supabase(path, init = {}) {
  const key = process.env.SUPABASE_SECRET_KEY;
  return fetch(`${process.env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}
function startOfDay(nowMs) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(nowMs)).map((part) => [part.type, part.value]));
  return new Date(nowMs - (((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + (nowMs % 1000)));
}
async function spentToday() {
  const response = await supabase(`/rest/v1/coach_calls?select=cost_usd&created_at=gte.${encodeURIComponent(startOfDay(Date.now()).toISOString())}`);
  if (!response.ok) throw new Error(`coach_calls could not be read (${response.status}). Has the migration been applied?`);
  return (await response.json()).reduce((sum, row) => sum + Number(row.cost_usd), 0);
}
async function householdId() {
  const response = await supabase('/rest/v1/households?select=id&slug=eq.charlotte');
  return response.ok ? (await response.json())[0]?.id ?? null : null;
}

async function main() {
  const model = process.env.COACH_MODEL;
  const limit = Number(process.env.COACH_DAILY_LIMIT_USD);
  if (!dry && (!process.env.ANTHROPIC_API_KEY || !model || !canPrice(model) || !(limit > 0) || !process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY)) {
    console.error('Run with: npx netlify dev:exec node scripts/coach-report.mjs. The coach and Supabase variables must be set, and COACH_MODEL must be priced.');
    process.exit(1);
  }
  const coach = dry ? null : createCoachModel({ apiKey: process.env.ANTHROPIC_API_KEY, model });
  const household = dry ? null : await householdId();
  const sections = [];
  const costs = [];
  for (const entry of cases()) {
    const want = expected(entry);
    let context;
    let content;
    let ctx;
    let schema;
    if (entry.kind === 'decline') {
      const { document } = setting(entry.at);
      const rows = [{ request_key: entry.requestKey, personId: entry.personId, items: [entry.item], answers: { [entry.item]: { answer: 'no' } } }];
      context = coachContext(seed, document, rows, { extra: declineSection(seed, document, rows, { itemId: entry.item, personId: entry.personId }) });
      content = [{ type: 'text', text: 'Write the coach card for this decline.' }];
      ctx = { now: entry.at, childIds: seed.children.map((c) => c.id), practiceIds: [], declinedItem: entry.item, itemTime: seed.planItems.find((i) => i.id === entry.item).time, movable: movableItems(seed, document).map((i) => i.id) };
      schema = DECLINE_SCHEMA;
    } else {
      const place = setting(entry.at, entry.capture?.produces, entry.capture?.id);
      context = coachContext(place.seed, place.document, [], { now: entry.at });
      const where = { today: 'Today', coach: 'the Coach tab', 'game-plan': 'the game plan' }[entry.surface];
      content = captureContent({ text: `She gave this to the coach on ${where}:\n\n${entry.text}`, image: entry.image });
      ctx = { now: entry.at, childIds: seed.children.map((c) => c.id), practiceIds: seed.people.filter((p) => p.contact?.kind === 'practice').map((p) => p.id), surface: entry.surface };
      schema = GIVE_SCHEMA;
    }
    if (dry) {
      console.log(`${entry.id}: context ${context.length} characters, input ${JSON.stringify(content).length}`);
      continue;
    }
    const spent = await spentToday();
    if (spent >= limit) {
      sections.push(`## ${entry.id}\n\nNot sent: today's cost ($${spent.toFixed(4)}) has reached the limit.`);
      break;
    }
    const started = Date.now();
    const result = await coach.run({ instructions: INSTRUCTIONS, context, content, schema, timeoutMs: 58_000 });
    const ms = Date.now() - started;
    const parsed = result.outcome === 'ok' ? parseCoachReply(entry.kind, result.json, ctx) : { reply: null, problems: [] };
    const voice = voiceOf(parsed.reply);
    const outcome = result.outcome === 'ok' && !parsed.reply ? 'invalid' : result.outcome;
    await supabase('/rest/v1/coach_calls', {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        household_id: household, user_id: null, kind: 'report', surface: entry.kind === 'give' ? entry.surface : null, model: result.model,
        input_tokens: result.usage.input, output_tokens: result.usage.output, cache_read_tokens: result.usage.cacheRead, cache_write_tokens: result.usage.cacheWrite,
        cost_usd: result.cost, duration_ms: ms, outcome, voice_passed: parsed.reply ? voice.passed : null, voice_rules: voice.rules, had_image: Boolean(entry.image),
      }),
    });
    costs.push({ id: entry.id, cost: result.cost, ms, usage: result.usage, outcome });
    console.log(`${entry.id}: ${outcome}, $${result.cost.toFixed(4)}, ${ms} ms, voice ${parsed.reply ? (voice.passed ? 'passed' : voice.rules.join(', ')) : 'n/a'}`);

    const reply = parsed.reply;
    const lines = [`## ${entry.id}`, '', `Moment and time: ${setting(entry.at).momentId}, ${say(entry.at)} · surface ${entry.surface ?? 'Today (decline card)'} · outcome **${outcome}** · $${result.cost.toFixed(4)} · ${ms} ms · tokens in ${result.usage.input}, cached ${result.usage.cacheRead}, written ${result.usage.cacheWrite}, out ${result.usage.output}`, ''];
    if (entry.kind === 'give') lines.push('**She gave:**', '', ...entry.text.split('\n').map((l) => `> ${l}`), ...(entry.image ? ['> (and the rotation calendar photo, a placeholder: O18)'] : []), '');
    lines.push('**The fixtures:**', '', `> ${want.text}`, '');
    if (!reply) lines.push(`**The live coach:** no usable reply (${outcome}).`, '');
    else if (reply.reply === 'card') {
      const card = reply.card;
      lines.push('**The live coach (card):**', '', `> ${card.text}`, '', `- Day: ${say(card.day)}`, `- Button: ${card.button ? `${card.button.type} ${card.button.item}${card.button.to ? ` to ${say(card.button.to)}` : ''}, "${card.button.label}", then "${card.button.followUp}"` : 'none'}`,
        ...card.backups.map((b, i) => `- Backup ${'BC'[i]}: ${b.type} ${b.item}${b.to ? ` to ${say(b.to)}` : ''}, "${b.label}": ${b.coachLine}`), '', '**Coach tab message:**', '', `> ${card.message}`, '');
    } else {
      lines.push(`**The live coach (${reply.reply}):**`, '', `> ${reply.text}`, '');
      if (reply.question) lines.push(`- Question: ${reply.question}`);
      if (reply.reply === 'read-back') lines.push(`- Source: ${reply.source} · day ${say(reply.day)} · ${reply.sure}${reply.sureNote ? ` (${reply.sureNote})` : ''}`, ...(reply.offer ? [`- Offer: "${reply.offer}", then "${reply.offerAfter}"`] : []));
      if (reply.reply === 'answer') lines.push(`- Based on: ${reply.basedOn.join('; ') || 'nothing'}`, `- Call: ${reply.callPersonId ?? 'none'} · ${reply.sure}${reply.sureNote ? ` (${reply.sureNote})` : ''}`);
      lines.push('');
      if (reply.reply === 'read-back') lines.push('**Items against the fixtures:**', '', ...compareItems(want.items, reply.items), '');
    }
    lines.push(`- Voice check: ${reply ? (voice.passed ? 'passed' : `failed: ${voice.rules.join(', ')}`) : 'n/a'}`);
    if (parsed.problems.length) lines.push(`- Dropped or corrected by the parse: ${parsed.problems.join(' ')}`);
    sections.push(lines.join('\n'));
  }
  if (dry) return;
  const total = costs.reduce((sum, entry) => sum + entry.cost, 0);
  const table = ['| Case | Outcome | Cost | Time | In | Cached | Out |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...costs.map((c) => `| ${c.id} | ${c.outcome} | $${c.cost.toFixed(4)} | ${(c.ms / 1000).toFixed(1)} s | ${c.usage.input} | ${c.usage.cacheRead} | ${c.usage.output} |`),
    `| **Total** | | **$${total.toFixed(4)}** | | | | |`];
  const report = [`# Live coach report`, '', `Model ${model}. Every case uses the instructions, context, parse and voice check netlify/functions/coach.js uses. Items are matched by child, day and time.`, '', ...table, '', ...sections].join('\n');
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${report}\n`);
  console.log(`\nTotal $${total.toFixed(4)}. Report: ${OUT}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
