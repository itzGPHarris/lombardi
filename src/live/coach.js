// The live coach's replies (spec §6, §7, §14 and §21; issues B5 and B20), independent of the model
// that writes them. Server side only: netlify/functions/coach.js and scripts/coach-report.mjs import
// it, because it runs the voice check, which reads files when run as a script. The browser receives
// replies already parsed.
//
// - GIVE_SCHEMA and DECLINE_SCHEMA: the JSON the model must return
// - parseCoachReply: checks a reply against the household, drops what can't be true and clips lengths
// - voiceOf: runs the voice check (scripts/voicecheck.mjs) on every line the coach wrote
//
// A line that fails the voice check is still shown. The failures are what the spike is for, and they
// are recorded in coach_calls (spec §21, "The coach's words").

import { inspectContent } from '../../scripts/voicecheck.mjs';
import { DAY_IDS, parseDayKey } from './coachItems.js';
import { COACH_LENGTHS } from './document.js';

const text = { type: 'string' };
const textOrNull = { type: ['string', 'null'] };
const sure = { type: 'string', enum: ['sure', 'unsure'] };

export const GIVE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'text', 'question', 'day', 'source', 'sure', 'sureNote', 'items', 'offer', 'offerAfter', 'basedOn', 'callPersonId'],
  properties: {
    reply: { type: 'string', enum: ['read-back', 'answer'] },
    text,
    question: textOrNull,
    day: textOrNull,
    source: text,
    sure,
    sureNote: text,
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['children', 'title', 'day', 'time', 'joins', 'sure', 'sureNote'],
        properties: {
          children: { type: 'array', items: text },
          title: text,
          day: text,
          time: textOrNull,
          joins: { type: 'string', enum: ['hers', 'suggested'] },
          sure,
          sureNote: text,
        },
      },
    },
    offer: textOrNull,
    offerAfter: textOrNull,
    basedOn: { type: 'array', items: text },
    callPersonId: textOrNull,
  },
};

const actionProperties = {
  type: { type: 'string', enum: ['take-it', 'move-mine'] },
  item: text,
  toDay: textOrNull,
  toTime: textOrNull,
  label: text,
  followUp: text,
};
const action = { type: 'object', additionalProperties: false, required: Object.keys(actionProperties), properties: actionProperties };
const backupProperties = { ...actionProperties, coachLine: text };

export const DECLINE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['day', 'text', 'button', 'backups', 'message'],
  properties: {
    day: text,
    text,
    button: { anyOf: [action, { type: 'null' }] },
    backups: { type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(backupProperties), properties: backupProperties } },
    message: text,
  },
};

const LIMITS = { ...COACH_LENGTHS, items: 10 };
// Text over its limit is cut at the end of its last whole sentence, so a line never stops mid-word.
// A single sentence over the limit is cut at its last whole word.
function clip(value, max) {
  const text = String(value ?? '').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  if (sentence > 0) return cut.slice(0, sentence + 1);
  const word = cut.lastIndexOf(' ');
  return word > 0 ? cut.slice(0, word) : cut;
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// A day the plan can hold: this week or next, as "0.thu" or "1.mon" relative to the demo week.
function dayIn(key, now) {
  const day = parseDayKey(key);
  if (!day || day.week < now.week || day.week > now.week + 1) return null;
  return day;
}

// ctx: { now, childIds, practiceIds, declinedItem, movable: [itemId], surface }
export function parseCoachReply(kind, json, ctx) {
  const problems = [];
  if (!json || typeof json !== 'object') return { reply: null, problems: ['The reply is not an object.'] };
  if (kind === 'decline') return parseDecline(json, ctx, problems);
  const answering = json.reply === 'answer' && ctx.surface === 'coach';
  if (json.reply === 'answer' && !answering) problems.push('An answer came back outside the Coach tab, so it is read back.');
  const items = [];
  for (const item of (Array.isArray(json.items) ? json.items : []).slice(0, LIMITS.items)) {
    const day = dayIn(item.day, ctx.now);
    if (!day) { problems.push(`An item's day is not this week or next: ${String(item.day)}.`); continue; }
    const time = TIME.test(item.time ?? '') ? item.time : null;
    if (item.time && !time) problems.push(`An item's time is not a time: ${String(item.time)}.`);
    const children = (item.children ?? []).filter((id) => ctx.childIds.includes(id));
    if ((item.children ?? []).length !== children.length) problems.push('An item named a child the household doesn\'t have.');
    items.push({
      children,
      title: clip(item.title, LIMITS.title),
      time: { ...day, time },
      joins: item.joins === 'hers' ? 'hers' : 'suggested',
      sure: item.sure === 'unsure' ? 'unsure' : 'sure',
      sureNote: clip(item.sureNote, LIMITS.line),
    });
  }
  const day = json.day ? dayIn(json.day, ctx.now) : null;
  const callPersonId = answering && ctx.practiceIds.includes(json.callPersonId) ? json.callPersonId : null;
  if (answering && json.callPersonId && !callPersonId) problems.push('The answer named someone who is not a professional in her circle.');
  const reply = answering ? {
    reply: 'answer',
    text: clip(json.text, LIMITS.text),
    basedOn: (json.basedOn ?? []).slice(0, LIMITS.basedOn).map((entry) => clip(entry, LIMITS.line)).filter(Boolean),
    callPersonId,
    day: null,
    sure: json.sure === 'unsure' ? 'unsure' : 'sure',
    sureNote: clip(json.sureNote, LIMITS.line),
  } : {
    reply: 'read-back',
    text: clip(json.text, LIMITS.text),
    question: json.question ? clip(json.question, LIMITS.line) : null,
    day: day ? { ...day, time: null } : null,
    source: clip(json.source, LIMITS.source) || 'you',
    sure: json.sure === 'unsure' ? 'unsure' : 'sure',
    sureNote: clip(json.sureNote, LIMITS.line),
    items,
    offer: json.offer ? clip(json.offer, LIMITS.label) : null,
    offerAfter: json.offerAfter ? clip(json.offerAfter, LIMITS.line) : null,
  };
  if (answering && !reply.basedOn.length) problems.push('The answer has no Based on line.');
  if (!reply.text) return { reply: null, problems: [...problems, 'The reply has no text.'] };
  return { reply, problems };
}

// One action the card or a backup can carry out in live mode (spec §21, issue B20): she takes the
// declined item herself, or she moves one of her own items. Anything that asks another person, or
// moves an item from her calendar or someone else's, is dropped (AGENTS.md rules 3 and 4).
function parseAction(entry, ctx, problems) {
  if (!entry || typeof entry !== 'object') return null;
  const label = clip(entry.label, LIMITS.label);
  const followUp = clip(entry.followUp, LIMITS.line);
  if (entry.type === 'take-it') {
    if (entry.item !== ctx.declinedItem) { problems.push('A take-it action named an item other than the one declined.'); return null; }
    return { type: 'take-it', item: entry.item, label, followUp };
  }
  if (entry.type === 'move-mine') {
    const day = dayIn(entry.toDay, ctx.now);
    if (!ctx.movable.includes(entry.item)) { problems.push(`A move named an item she can't move: ${String(entry.item)}.`); return null; }
    if (!day || !TIME.test(entry.toTime ?? '')) { problems.push('A move had no day or time it could use.'); return null; }
    return { type: 'move-mine', item: entry.item, to: { ...day, time: entry.toTime }, label, followUp };
  }
  problems.push(`An action of a kind live mode can't carry out: ${String(entry.type)}.`);
  return null;
}

function parseDecline(json, ctx, problems) {
  const day = dayIn(json.day, ctx.now);
  const button = parseAction(json.button, ctx, problems);
  const backups = (Array.isArray(json.backups) ? json.backups : [])
    .map((entry) => {
      const parsed = parseAction(entry, ctx, problems);
      return parsed && { ...parsed, coachLine: clip(entry.coachLine, LIMITS.line) };
    })
    .filter(Boolean)
    .slice(0, 2);
  if ((json.backups ?? []).length > 2) problems.push('More than two backups came back.');
  const card = {
    day: day ? { ...day, time: null } : { ...ctx.itemTime, time: null },
    text: clip(json.text, LIMITS.line),
    button,
    backups,
    message: clip(json.message, LIMITS.text),
  };
  if (!day) problems.push('The card\'s day is not this week or next.');
  if (!card.text) return { reply: null, problems: [...problems, 'The card has no text.'] };
  return { reply: { reply: 'card', card }, problems };
}

// Every line the coach wrote, checked as the voice check checks a coach string in a seed.
// The live coach never speaks as itself (Greg, 3 December 2026, issue B39). The fixtures' scripted
// lines still do, so this is checked here for the live coach only, not in scripts/voicecheck.mjs. The
// button labels "Yes, I can" and "No, I can't" may be quoted.
const FIRST_PERSON = /\b(I|I'd|I'll|I'm|I've|me|my|myself|we|we'd|we'll|let's)\b/i;
const QUOTED_LABELS = /Yes, I can|No, I can't/g;
const strings = (value) => (typeof value === 'string' ? [value]
  : Array.isArray(value) ? value.flatMap(strings)
    : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);

export function firstPerson(reply) {
  return strings(reply).some((text) => FIRST_PERSON.test(text.replace(QUOTED_LABELS, '')));
}

export function voiceOf(reply) {
  if (!reply) return { passed: true, rules: [] };
  const { errors } = inspectContent({ from: 'coach', ...reply }, { file: 'live-coach' });
  const rules = [...new Set(errors.map((error) => error.rule))];
  if (firstPerson(reply)) rules.push('first-person');
  return { passed: rules.length === 0, rules };
}

export { DAY_IDS };
