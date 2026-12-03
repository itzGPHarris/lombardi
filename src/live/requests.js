// Live requests (spec §9 and §21, issue B4). Pure functions only, shared by Charlotte's browser,
// Edward's browser and the web page a link opens:
//
// - requestRow: the row her Send writes, holding exactly what she sent
// - sendWrites: whether her Send on a draft writes a request at this point in the moment
// - makeToken, linkFor and smsHref: the link for someone without MVP and the text she sends herself
// - seedWithLiveAnswers: the answers laid over her plan, in the seed steps' own shape
// - scriptedOutcome: the scripted step or decline branch an answer matches, if any
// - answerNotification: what she hears when an answer arrives
// - liveCard and liveRecipientView: the recipient's card and Today, drawn from rows alone
//
// Every word comes from src/copy/requests.js. Every time is a demo time (AGENTS.md rule 2).

import { datelineParts, formatDateline, formatTime } from '../demo/calendar.js';
import { fillDates, relativeDay } from '../demo/dateTokens.js';
import { fill } from '../demo/today.js';
import { momentAt } from '../demo/tabs.js';
import { nextStep, playsFromTrigger } from '../demo/steps.js';
import * as words from '../copy/requests.js';

const capitalize = (text) => text.replace(/^\w/, (letter) => letter.toUpperCase());
const sameDay = (a, b) => a.week === b.week && a.day === b.day;

// The channels that reach a person and come back with an answer. A handoff goes to another app and
// writes no row (spec §9).
export const LIVE_CHANNELS = ['in-mvp', 'text-link'];

// ---------------------------------------------------------------------------------------------
// Sending

// The row her Send writes: the request as she sent it, with the text she edited, the heading and each
// item's words as the recipient reads them, and the demo time she sent it. Null for a handoff or a
// request the seed doesn't hold.
export function requestRow({ seed, momentId, played, requestId, text }) {
  const request = seed.requests.find((entry) => entry.id === requestId);
  if (!request || !LIVE_CHANNELS.includes(request.channel) || !request.to) return null;
  const { now, find, anchor } = momentAt(seed, momentId, played);
  const sent = request.sent ?? nextStep(momentId, played)?.at ?? now;
  const parent = seed.people.find((person) => person.group === 'parent');
  const lines = (request.items ?? []).map(({ item: itemId, label }) => {
    const item = find.item(itemId) ?? seed.planItems.find((entry) => entry.id === itemId);
    const chips = (item?.children ?? [])
      .map((childId) => seed.children.find((child) => child.id === childId)?.name)
      .filter((name) => name && !label.includes(name));
    return { item: itemId, label, time: item?.time ?? sent, chips };
  });
  return {
    request_key: request.id,
    personId: request.to,
    sender_name: parent?.shortName ?? parent?.name,
    heading: fillDates(request.heading, { demoWeekStart: anchor, now: sent }),
    text,
    items: lines.map((line) => line.item),
    lines,
    channel: request.channel,
    sent,
  };
}

// 32 random bytes, so 256 bits, in base64url: 43 characters. The browser's own generator, never
// Math.random.
export function makeToken(random = (bytes) => crypto.getRandomValues(bytes)) {
  const bytes = random(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// The token sits after the #, so it never reaches Netlify's logs or a Referer header.
export function linkFor(origin, token) {
  return `${origin}/r#${token}`;
}

// The token's SHA-256 in hex, which is all the database keeps.
export async function tokenHash(token, subtle = crypto.subtle) {
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// The text she sends herself from her own Messages app (spec §21, standing decision 7): the fixtures'
// words for the text to Ms. Reyes in C-06b, "Charlotte sent you a request through MVP. You can answer
// here:", and the link. Only the link's address differs from the fixtures' mvp.example.
export function smsHref(number, link) {
  const digits = String(number ?? '').replace(/[^0-9+]/g, '');
  return `sms:${digits}?&body=${encodeURIComponent(`${words.textMessage} ${link}`)}`;
}

// ---------------------------------------------------------------------------------------------
// Her side: answers laid over the plan

// A row's answers as a list, in the order of its items.
export function answersOf(row) {
  return (row.items ?? []).filter((item) => row.answers?.[item]).map((item) => ({ item, ...row.answers[item] }));
}

// The answers as a patch in the seed steps' own shape (src/demo/today.js, applySteps): a yes makes
// the person the owner with the status accepted, and a note with it shows under the item with the
// Updated mark, as C-04b scripts it; a no sets the status declined. A note never edits the plan.
export function answerPatch(rows) {
  const items = {};
  const requests = {};
  for (const row of rows) {
    const answers = answersOf(row);
    if (!answers.length) continue;
    requests[row.request_key] = {
      state: row.state,
      answers: answers.map(({ item, answer, note, at }) => ({ item, answer, note: note ?? null, at })),
    };
    for (const { item, answer, note } of answers) {
      items[item] = answer === 'yes'
        ? { owner: row.personId, status: { state: 'accepted', person: row.personId }, ...(note ? { answerNote: note, marks: [{ kind: 'updated' }] } : {}) }
        : { status: { state: 'declined', person: row.personId } };
    }
  }
  return { items, requests };
}

const mergeById = (base = {}, patch = {}) => {
  const next = { ...base };
  for (const [id, change] of Object.entries(patch)) next[id] = { ...(base[id] ?? {}), ...change };
  return next;
};

// The seed with the answers laid over the last step played, so they sit on top of everything the
// moment has scripted so far, the same way seedWithDraft derives a seed for her first board. Rows
// exist only for requests sent in this moment, because a jump or Reset deletes them, so a send step
// has always played.
export function seedWithLiveAnswers(seed, momentId, played, rows) {
  const patch = answerPatch(rows ?? []);
  if (!played || (!Object.keys(patch.items).length && !Object.keys(patch.requests).length)) return seed;
  return {
    ...seed,
    moments: seed.moments.map((moment) => {
      if (moment.id !== momentId || !moment.steps?.[played - 1]) return moment;
      const steps = [...moment.steps];
      const step = steps[played - 1];
      const set = step.set ?? {};
      steps[played - 1] = {
        ...step,
        set: { ...set, items: mergeById(set.items, patch.items), requests: mergeById(set.requests, patch.requests) },
      };
      return { ...moment, steps };
    }),
  };
}

const sameAnswers = (scripted, live) => scripted.length === live.length && scripted.every((entry) => {
  const match = live.find((item) => item.item === entry.item);
  return match && match.answer === entry.answer && (match.note ?? null) === (entry.note ?? null);
});

// The scripted outcome a live answer matches (issue B4, Greg's decision of 2 December 2026):
// { step: true } when it is the moment's next scripted answer, so the step plays as the fixtures
// write it, or { branch } when it is a no and the moment scripts a decline for that request, so the
// branch's coach card returns. Null otherwise.
export function scriptedOutcome(seed, momentId, played, row) {
  const moment = seed.moments.find((entry) => entry.id === momentId);
  const live = answersOf(row);
  if (!moment || !live.length) return null;
  const next = nextStep(momentId, played);
  const scripted = next?.trigger === `answer:${row.request_key}` ? moment.steps?.[played]?.set?.requests?.[row.request_key]?.answers : null;
  if (scripted && sameAnswers(scripted, live)) return { step: true };
  if (live.some((entry) => entry.answer === 'no')) {
    const branch = Object.entries(moment.branches ?? {})
      .find(([, value]) => value.set?.requests?.[row.request_key]?.state === 'declined');
    if (branch) return { branch: branch[0] };
  }
  return null;
}

// What she hears when an answer arrives, from fixtures section 4, "Requests": a first answer of yes
// to everything in the fixtures' words for that request, a no as "{person} can't do {day}.", and a
// changed answer as "{person} changed his answer for {day}.".
export function answerNotification(seed, momentId, played, row, previousRevision = 0) {
  const answers = answersOf(row);
  if (!answers.length) return null;
  const person = seed.people.find((entry) => entry.id === row.personId);
  const name = person?.shortName ?? person?.name;
  const { now, anchor } = momentAt(seed, momentId, played);
  const dayOf = (itemId) => {
    const line = row.lines?.find((entry) => entry.item === itemId);
    return line ? relativeDay(line.time, now, anchor) : null;
  };
  const declined = answers.find((entry) => entry.answer === 'no');
  if (previousRevision > 0) return fill(words.notificationChanged, { person: name, day: dayOf((declined ?? answers[0]).item) });
  if (declined) return fill(words.notificationNo, { person: name, day: dayOf(declined.item) });
  if (answers.length === (row.items ?? []).length) return words.notificationYes[row.request_key] ?? null;
  return null;
}

// ---------------------------------------------------------------------------------------------
// The recipient's side, drawn from rows alone

function sentLine(time, now, anchor) {
  if (!time) return null;
  if (sameDay(time, now)) return fill(words.sent, { time: formatTime(time.time) });
  return fill(words.sentOnDay, { day: relativeDay(time, now, anchor), time: formatTime(time.time) });
}

// One card in the shape RequestCard draws (src/demo/requests.js, requestCard), marked live so each
// item takes a real answer. web is true for the page a link opens.
export function liveCard(row, now, anchor, { web = false } = {}) {
  const answers = row.answers ?? {};
  const rows = (row.lines ?? []).map((line) => {
    const answer = answers[line.item]?.answer;
    return {
      id: line.item,
      day: capitalize(relativeDay(line.time, now, anchor)),
      chips: line.chips ?? [],
      label: line.label,
      answer: answer ? (answer === 'yes' ? words.yesICan : words.noICant) : null,
      choice: answer ?? null,
    };
  });
  const note = Object.values(answers).find((entry) => entry?.note)?.note ?? null;
  return {
    id: row.id ?? 'link',
    live: true,
    heading: row.heading,
    sent: sentLine(row.sent, now, anchor),
    text: row.text,
    rows,
    answered: rows.length > 0 && rows.every((entry) => entry.answer),
    yourNote: note ? `${words.yourNote} ${note}` : null,
    changing: null,
    scripted: null,
    words: {
      yes: words.yesICan,
      no: words.noICant,
      change: words.change,
      addNote: fill(words.addNoteFor, { person: row.sender_name ?? row.senderName }),
      sendAnswer: words.sendAnswer,
      after: web ? words.afterAnsweringWeb : words.afterAnswering,
      noMvpNeeded: web ? words.noMvpNeeded : null,
    },
  };
}

// The demo time the recipient's side is drawn at: when the newest request was sent, since live mode
// keeps the demo calendar and the recipient has no moment of his own (issue B4).
export function recipientNow(rows) {
  const index = (time) => time.week * 7 * 1440 + ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(time.day) * 1440
    + Number(time.time.slice(0, 2)) * 60 + Number(time.time.slice(3, 5));
  return rows.map((row) => row.sent).filter(Boolean).sort((a, b) => index(b) - index(a))[0] ?? null;
}

// His Today in live mode (spec §9, "The recipient's view"): his monogram, the dateline and the
// request cards sent to him, and nothing else of her plan. With no requests yet, the dateline is the
// start of the demo week.
export function liveRecipientView(rows, account, seed) {
  const anchor = seed.meta.demoWeekStart;
  const now = recipientNow(rows) ?? seed.moments[0].time;
  const parts = datelineParts(now, anchor, { eveningFrom: seed.meta.eveningFrom ?? '19:00' });
  return {
    person: { name: account.name, initial: account.name[0] },
    hasMVP: true,
    dateline: { text: formatDateline(parts), icon: parts.icon },
    cards: rows.map((row) => liveCard(row, now, anchor)),
  };
}

// Whether Send on a draft writes a request in live mode: only when sending it is the moment's next
// scripted step. Anywhere else the draft's Send is unavailable, because it would write nothing and
// Edward's phone would stay empty (issue B40).
export function sendWrites({ momentId, played, requestId }) {
  return playsFromTrigger(nextStep(momentId, played), `send:${requestId}`);
}
