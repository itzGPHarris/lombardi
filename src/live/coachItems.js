// The live coach's records, laid over the scripted plan (spec §21, standing decision 4; issue B9).
// Pure functions only, shared by the browser and netlify/functions/coach.js.
//
// The screens work the plan out from the seed, the moment and the steps played, so the coach's records
// are written into the seed in its own shape, the same way src/live/requests.js lays live answers over
// it: its captures, plan items, conversation, coach cards and runs, and on the current moment the
// conversation ids, the review card, the coach card and the read-back strip. No screen knows the coach
// is live.
//
// What joins how follows fixtures section 2, "What the coach adds for her": what she says about her
// own week and a change to her children's school day join the plan as hers, with "You" as owner, no
// status and their source, and a proposal from someone else or an event she would choose to attend
// waits as Suggested on the review card, and on Today behind the coach card's one button (C-03a).
//
// Every word that isn't the coach's own comes from src/copy. The coach's own words are the one
// exception to AGENTS.md rule 1, which is why live mode is never presented (rule 15).

import { applySteps } from '../demo/today.js';
import { COACH_CAPS, COACH_LENGTHS as L, COACH_TEXT_MAX, emptyCoach } from './document.js';
import { coachCard as cardWords } from '../copy/today.js';
import { callPractice } from '../copy/coach.js';

export const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// "0.thu" is this week's Thursday and "1.mon" next week's Monday, relative to the demo week.
export function parseDayKey(key) {
  const match = /^(-?\d+)\.(mon|tue|wed|thu|fri|sat|sun)$/.exec(String(key ?? ''));
  return match ? { week: Number(match[1]), day: match[2] } : null;
}

export const dayKeyOf = (time) => `${time.week}.${time.day}`;

const clip = (text, max = COACH_TEXT_MAX) => String(text ?? '').slice(0, max);
const isEmpty = (coach) => !coach || Object.keys(COACH_CAPS).every((key) => !coach[key]?.length);
const nextN = (coach) => 1 + Math.max(0, ...coach.messages.map((entry) => entry.n ?? 0), ...coach.cards.map((entry) => entry.n ?? 0));

// ---------------------------------------------------------------------------------------------
// Records from a reply (the browser's reducer, src/live/reducer.js)

// Keeps each list under its cap by dropping the oldest captures, with everything they produced.
function trimmed(coach) {
  let next = coach;
  while (next.captures.length > COACH_CAPS.captures || next.items.length > COACH_CAPS.items || next.messages.length > COACH_CAPS.messages) {
    const oldest = next.captures[0]?.id;
    if (!oldest) break;
    next = {
      ...next,
      captures: next.captures.slice(1),
      items: next.items.filter((item) => item.capture !== oldest),
      messages: next.messages.filter((message) => message.capture !== oldest),
    };
  }
  return { ...next, cards: next.cards.slice(-COACH_CAPS.cards) };
}

// What she gave the coach and the parsed reply (src/live/coach.js, parseCoachReply) as records.
// capture is { id, at, entry, surface, text, hadImage }.
export function withReply(coach = emptyCoach(), capture, reply) {
  const base = { ...emptyCoach(), ...coach };
  const n = nextN(base);
  const sourceName = reply.reply === 'read-back' ? reply.source : 'you';
  const record = { ...capture, text: clip(capture.text), sourceName: clip(sourceName, L.source) };
  const items = reply.reply === 'read-back' ? reply.items.map((item, index) => ({
    id: `${capture.id}-i${index + 1}`,
    capture: capture.id,
    children: item.children,
    title: clip(item.title, L.title),
    time: item.time,
    joins: item.joins,
    state: item.joins,
    sure: item.sure,
    sureNote: clip(item.sureNote, L.line),
  })) : [];
  const suggested = items.some((item) => item.joins === 'suggested');
  const message = {
    id: `${capture.id}-m`,
    n,
    capture: capture.id,
    kind: reply.reply,
    surface: capture.surface,
    text: clip(reply.text),
    question: reply.question ? clip(reply.question, L.line) : null,
    basedOn: reply.reply === 'answer' ? reply.basedOn.slice(0, L.basedOn).map((entry) => clip(entry, L.line)) : [],
    callPersonId: reply.reply === 'answer' ? reply.callPersonId : null,
    day: reply.day ?? null,
    sure: reply.sure ?? 'sure',
    sureNote: clip(reply.sureNote ?? '', L.line),
    // On Today, what the coach took from someone else's document waits behind one button (C-03a).
    offer: capture.surface === 'today' && suggested && reply.offer
      ? { label: clip(reply.offer, L.label), after: reply.offerAfter ? clip(reply.offerAfter, L.line) : null, state: 'open' }
      : null,
  };
  return trimmed({
    ...base,
    captures: [...base.captures, record],
    items: [...base.items, ...items],
    messages: [...base.messages, message],
  });
}

// "Add the cans to Mallory's list", "No thanks" and Undo on the card's offer: each item the read-back
// suggested is added, turned down or returned to waiting.
export function withOffer(coach, messageId, state) {
  const message = coach.messages.find((entry) => entry.id === messageId);
  if (!message?.offer) return coach;
  const itemState = { added: 'added', dismissed: 'dismissed', open: 'suggested' }[state];
  return {
    ...coach,
    messages: coach.messages.map((entry) => (entry.id === messageId ? { ...entry, offer: { ...entry.offer, state } } : entry)),
    items: coach.items.map((item) => (item.capture === message.capture && item.joins === 'suggested' ? { ...item, state: itemState } : item)),
  };
}

// Add to the game plan or No thanks on the review card or the item page, for one item.
export function withItemState(coach, itemId, state) {
  if (!coach.items.some((item) => item.id === itemId && item.joins === 'suggested')) return coach;
  return { ...coach, items: coach.items.map((item) => (item.id === itemId ? { ...item, state } : item)) };
}

// The coach card for a decline the moment doesn't script (issue B20). A card is written as "asking"
// before the call, so a reload or a second tab never asks twice for the same answer.
export const cardId = (requestKey, revision) => `decline-${requestKey}-${revision}`;
export function hasCard(coach, requestKey, revision) {
  return (coach?.cards ?? []).some((card) => card.requestKey === requestKey && card.revision === revision);
}
export function withAskingCard(coach = emptyCoach(), { requestKey, revision, item, at }) {
  const base = { ...emptyCoach(), ...coach };
  if (hasCard(base, requestKey, revision)) return base;
  return trimmed({ ...base, cards: [...base.cards, { id: cardId(requestKey, revision), n: nextN(base), requestKey, revision, item, at, state: 'asking' }] });
}
export function withCardReply(coach, id, card) {
  return { ...coach, cards: coach.cards.map((entry) => (entry.id === id ? { ...entry, ...(card ? { state: 'ready', ...card } : { state: 'failed' }) } : entry)) };
}

// ---------------------------------------------------------------------------------------------
// The overlay

const mergeById = (base = {}, patch = {}) => {
  const next = { ...base };
  for (const [id, change] of Object.entries(patch)) next[id] = { ...(base[id] ?? {}), ...change };
  return next;
};
const mergeList = (list = [], patch = {}) => {
  const byId = new Map(list.map((entry) => [entry.id, entry]));
  for (const [id, change] of Object.entries(patch)) byId.set(id, { ...(byId.get(id) ?? { id }), ...change });
  return [...byId.values()];
};

// Writes the overlay onto the last step played, or onto the moment's own state before any step, so
// it sits on top of everything the moment has scripted so far.
function layOver(moment, played, { items, conversation, reviewCard, coachCard, strip }) {
  if (!played || !moment.steps?.[played - 1]) {
    const state = { ...(moment.state ?? {}) };
    state.planItems = mergeList(state.planItems, items);
    state.conversation = [...(state.conversation ?? []), ...conversation];
    state.reviewCard = reviewCard;
    if (coachCard !== undefined) state.today = { ...(state.today ?? {}), coachCard };
    if (strip) state.readBackStrip = strip;
    return { ...moment, state };
  }
  const steps = [...moment.steps];
  const step = steps[played - 1];
  const set = { ...(step.set ?? {}) };
  set.items = mergeById(set.items, items);
  set.conversation = [...(set.conversation ?? []), ...conversation];
  set.reviewCard = reviewCard;
  const show = { ...(step.show ?? {}) };
  if (coachCard !== undefined) show.today = { ...(show.today ?? {}), coachCard };
  if (strip) show.gamePlan = { ...(show.gamePlan ?? {}), readBackStrip: strip };
  steps[played - 1] = { ...step, set, show };
  return { ...moment, steps };
}

const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

// The run the Leave sheet opens for a declined item: the run it is a stop on, or, when it is on none,
// one drawn from home to the item's place and back, as the seed's runs are (spec §5).
function runFor(seed, item) {
  const existing = seed.runs.find((run) => run.stops.some((stop) => stop.item === item.id));
  if (existing) return existing;
  if (!item.place || !item.time?.time) return null;
  const drive = seed.travel.find((leg) => (leg.from === 'home' && leg.to === item.place) || (leg.to === 'home' && leg.from === item.place))?.minutes ?? 0;
  return {
    id: `live-run-${item.id}`,
    day: { week: item.time.week, day: item.time.day, time: null },
    stops: [
      { place: 'home', item: null, on: [], off: [], leaveAt: clock(Math.max(0, minutes(item.time.time) - drive)) },
      { place: item.place, item: item.id, on: [], off: [], dueAt: item.time.time },
      { place: 'home', item: null, on: [], off: [] },
    ],
  };
}

// What one of the card's actions changes in her plan (src/live/coach.js, the decline schema): she takes
// the item herself, or she moves one of her own items. Nothing asks another person.
function actionPatch(action, parentId) {
  if (!action) return {};
  if (action.type === 'take-it') return { [action.item]: { owner: parentId, status: null } };
  if (action.type === 'move-mine') return { [action.item]: { time: action.to } };
  return {};
}

function sourceFor(item, captures) {
  const capture = captures.find((entry) => entry.id === item.capture);
  return !capture || capture.sourceName === 'you' ? 'you' : capture.id;
}

export function seedWithCoach(seed, momentId, played, coach, { cardAnswers = {} } = {}) {
  if (isEmpty(coach)) return seed;
  const moment = seed.moments.find((entry) => entry.id === momentId);
  if (!moment) return seed;
  const parentId = seed.people.find((person) => person.group === 'parent')?.id;
  const { state } = applySteps(moment, played);
  const captures = coach.captures ?? [];

  // Captures, so each item and read-back has its source link, "From you · today".
  const seedCaptures = captures.map((capture) => ({
    id: capture.id,
    entry: capture.entry === 'photo' ? 'camera' : 'typed',
    sourceName: capture.sourceName,
    medium: null,
    label: capture.sourceName,
    received: capture.at,
  }));

  // Items: what joins as hers is in the plan with "You" as owner and no status; a suggestion waits on
  // the review card until she adds it, and one she turned down is gone.
  const kept = (coach.items ?? []).filter((item) => item.state !== 'dismissed');
  const planItems = kept.map((item) => {
    const inPlan = item.state !== 'suggested';
    return {
      id: item.id,
      time: item.time,
      title: item.title,
      children: item.children,
      place: null,
      kind: 'this-week',
      type: item.time.time ? 'event' : 'task',
      forEvent: null,
      fromCalendar: false,
      source: [sourceFor(item, captures)],
      inPlan,
      owner: inPlan ? parentId : null,
      status: inPlan ? null : { state: 'proposed' },
    };
  });
  const reviewCard = [...(state.reviewCard ?? []), ...kept.filter((item) => item.state === 'suggested').map((item) => item.id)];

  // The conversation: her words, then the coach's read-back or answer, and the full message behind each
  // coach card the coach wrote for a decline.
  const conversation = [];
  const entries = [];
  for (const message of coach.messages ?? []) {
    const capture = captures.find((entry) => entry.id === message.capture);
    if (!capture) continue;
    if (capture.text) {
      entries.push({ id: `${capture.id}-hers`, from: 'parent', kind: capture.surface === 'coach' && message.kind === 'answer' ? 'question' : 'capture', capture: capture.id, text: capture.text, at: capture.at });
    }
    const person = message.callPersonId ? seed.people.find((entry) => entry.id === message.callPersonId) : null;
    entries.push({
      id: message.id,
      from: 'coach',
      kind: message.kind,
      capture: capture.id,
      at: capture.at,
      text: message.question ? `${message.text} ${message.question}` : message.text,
      ...(message.kind === 'read-back' ? { source: capture.id } : {}),
      ...(message.kind === 'answer' ? { basedOn: message.basedOn } : {}),
      ...(person?.contact?.kind === 'practice' ? { actions: [{ label: callPractice.replace('{place}', person.contact.label), action: `call:${person.practice ?? person.id}` }] } : {}),
    });
  }
  const ready = (coach.cards ?? []).filter((card) => card.state === 'ready');
  for (const card of ready) {
    if (card.message) entries.push({ id: `${card.id}-message`, from: 'coach', kind: 'plan', at: card.at ?? null, text: card.message });
  }
  conversation.push(...entries.map((entry) => entry.id));

  // The newest thing the coach said on Today is the coach card, and on the game plan the strip.
  const coachCards = [];
  const runs = [];
  const patches = {};
  let coachCard;
  const newest = [...(coach.messages ?? []).filter((message) => message.surface === 'today'), ...ready]
    .sort((a, b) => (a.n ?? 0) - (b.n ?? 0)).at(-1);
  for (const card of ready) {
    const id = `live-${card.id}`;
    const item = seed.planItems.find((entry) => entry.id === card.item);
    const run = item && card.backups.length ? runFor(seed, { ...item, ...(state.planItems ?? []).find((entry) => entry.id === item.id) }) : null;
    const after = (action) => ({ chosenText: null, text: action?.followUp ?? null, button: null, link: cardWords.undo, meta: cardWords.gamePlanUpdated });
    const labels = ['b', 'c'];
    coachCards.push({
      id,
      day: card.day,
      text: card.text,
      button: card.button ? { label: card.button.label, action: 'accept', line: cardWords.updatesYourGamePlan } : null,
      secondary: run ? { label: cardWords.otherOptions, action: `open-leave-sheet:${run.id}` } : null,
      after: {
        agree: after(card.button),
        ...Object.fromEntries(card.backups.map((backup, index) => [labels[index], { ...after(backup), chosenText: backup.coachLine }])),
      },
    });
    if (run) {
      runs.push({
        ...run,
        backups: card.backups.map((backup, index) => ({
          label: labels[index].toUpperCase(),
          coachLine: backup.coachLine,
          button: { label: backup.label, action: `choose:${labels[index]}` },
          dependsOn: null,
          result: null,
        })),
      });
    }
    const answer = cardAnswers[id];
    const chosen = answer === 'agree' ? card.button : labels.includes(answer) ? card.backups[labels.indexOf(answer)] : null;
    Object.assign(patches, actionPatch(chosen, parentId));
    if (newest === card) coachCard = { id, state: 'open' };
  }
  if (newest && newest.capture) {
    const capture = captures.find((entry) => entry.id === newest.capture);
    const id = `live-${newest.id}`;
    const offer = newest.offer;
    if (offer?.state !== 'dismissed') {
      coachCards.push({
        id,
        day: newest.day ?? { ...capture.at, time: null },
        reading: capture.hadImage ? 'photo' : 'text',
        text: newest.question ? `${newest.text} ${newest.question}` : newest.text,
        button: offer ? { label: offer.label, action: `live-add:${newest.id}`, line: cardWords.updatesYourGamePlan } : null,
        secondary: offer ? { label: cardWords.noThanks, action: `live-dismiss:${newest.id}` } : null,
        after: { agree: { chosenText: null, text: offer?.after ?? null, button: null, link: cardWords.undo, meta: cardWords.gamePlanUpdated } },
      });
      coachCard = { id, state: offer?.state === 'added' ? 'agree' : 'open' };
    } else coachCard = null;
  }
  const lastPlan = (coach.messages ?? []).filter((message) => message.surface === 'game-plan').at(-1);
  const latest = [...(coach.messages ?? []), ...ready].sort((a, b) => (a.n ?? 0) - (b.n ?? 0)).at(-1);
  const strip = lastPlan && lastPlan === latest ? {
    day: lastPlan.day ?? { ...captures.find((entry) => entry.id === lastPlan.capture)?.at, time: null },
    coachText: lastPlan.question ? `${lastPlan.text} ${lastPlan.question}` : lastPlan.text,
  } : null;

  const items = Object.fromEntries(Object.entries(patches));
  return {
    ...seed,
    captures: [...seed.captures, ...seedCaptures],
    planItems: [...seed.planItems, ...planItems],
    conversation: [...seed.conversation, ...entries],
    coachCards: [...seed.coachCards, ...coachCards],
    runs: [...seed.runs.filter((run) => !runs.some((entry) => entry.id === run.id)), ...runs],
    moments: seed.moments.map((entry) => (entry.id === momentId
      ? layOver(entry, played, { items, conversation, reviewCard, coachCard, strip })
      : entry)),
  };
}
