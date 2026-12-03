import { describe, expect, it } from 'vitest';
import charlotte from '../../src/data/households/charlotte.json';
import { momentAt, gamePlanView, coachView } from '../../src/demo/tabs.js';
import { todayView } from '../../src/demo/today.js';
import { emptyToday } from '../../src/demo/session.js';
import {
  COACH_CAPS, COACH_LENGTHS as L, COACH_TEXT_MAX, MAX_DOCUMENT_BYTES, buildDocument, coachProblems as coachProblemsOf, documentProblems,
  emptyCoach, freshDocument, seedableMoments,
} from '../../src/live/document.js';
import {
  cardId, hasCard, seedWithCoach, withAskingCard, withCardReply, withItemState, withOffer, withReply,
} from '../../src/live/coachItems.js';

// The live coach's records in the plan document and laid over the scripted plan (spec §21, issues B5
// and B9). What joins as hers and what waits follows fixtures section 2, "What the coach adds for her".

const seed = charlotte;
const at = { week: 0, day: 'mon', time: '09:00' };
const capture = (id, surface = 'coach', extra = {}) => ({ id, at, entry: 'typed', surface, text: 'Yoga at 9:30 tomorrow.', hadImage: false, ...extra });
const readBack = (items, extra = {}) => ({
  reply: 'read-back', text: 'Your yoga class is in your plan for tomorrow at 9:30am.', question: null, day: null,
  source: 'you', sure: 'sure', sureNote: '', items, offer: null, offerAfter: null, ...extra,
});
const yoga = { children: [], title: 'Yoga', time: { week: 0, day: 'tue', time: '09:30' }, joins: 'hers', sure: 'sure', sureNote: '' };
const fair = { children: ['alexis'], title: 'Harvest fair', time: { week: 0, day: 'sat', time: '10:00' }, joins: 'suggested', sure: 'unsure', sureNote: 'The flyer gives no end time.' };

describe('the coach records', () => {
  it('joins typed yoga as hers: in the plan, "You" as owner, no status, from you', () => {
    const coach = withReply(emptyCoach(), capture('cap-live-a1'), readBack([yoga]));
    expect(coach.items[0]).toMatchObject({ id: 'cap-live-a1-i1', joins: 'hers', state: 'hers' });
    const laid = seedWithCoach(seed, 'C-01', 0, coach);
    const { find } = momentAt(laid, 'C-01', 0);
    const item = find.item('cap-live-a1-i1');
    expect(item).toMatchObject({ inPlan: true, owner: 'charlotte', status: null, title: 'Yoga' });
    expect(item.source).toEqual(['you']);
  });

  it('keeps an item taken from a document waiting as Suggested, on the review card', () => {
    const coach = withReply(emptyCoach(), capture('cap-live-b1', 'game-plan', { entry: 'photo', hadImage: true, text: '' }),
      readBack([fair], { source: 'the Cedar Grove flyer' }));
    const laid = seedWithCoach(seed, 'C-01', 0, coach);
    const { find, state } = momentAt(laid, 'C-01', 0);
    expect(find.item('cap-live-b1-i1')).toMatchObject({ inPlan: false, status: { state: 'proposed' } });
    expect(state.reviewCard).toContain('cap-live-b1-i1');
    const { reviewCard } = gamePlanView({ seed: laid, momentId: 'C-01', played: 0, opened: [], notes: {} });
    expect(JSON.stringify(reviewCard)).toContain('cap-live-b1-i1');
  });

  it('adds, turns down and undoes a suggested item on its record, never one that joined as hers', () => {
    let coach = withReply(emptyCoach(), capture('cap-live-c1'), readBack([yoga, fair]));
    coach = withItemState(coach, 'cap-live-c1-i2', 'added');
    expect(coach.items[1].state).toBe('added');
    expect(withItemState(coach, 'cap-live-c1-i1', 'dismissed').items[0].state).toBe('hers');
    const laid = seedWithCoach(seed, 'C-01', 0, coach);
    expect(momentAt(laid, 'C-01', 0).find.item('cap-live-c1-i2')).toMatchObject({ inPlan: true, owner: 'charlotte', status: null });
    coach = withItemState(coach, 'cap-live-c1-i2', 'dismissed');
    const gone = seedWithCoach(seed, 'C-01', 0, coach);
    expect(momentAt(gone, 'C-01', 0).state.reviewCard ?? []).not.toContain('cap-live-c1-i2');
  });

  it('puts a Today read-back on the coach card with its one button, and the offer adds what waits', () => {
    const reply = readBack([fair], { offer: 'Add the fair to the plan', offerAfter: 'Alexis has the harvest fair on Saturday at 10am.' });
    let coach = withReply(emptyCoach(), capture('cap-live-d1', 'today'), reply);
    const view = (c) => {
      const laid = seedWithCoach(seed, 'C-01', 0, c);
      return todayView({ seed: laid, articles: [], momentId: 'C-01', played: 0, at: null, local: emptyToday() }).coachCard;
    };
    expect(view(coach)).toMatchObject({ id: 'live-cap-live-d1-m', state: 'open', button: { label: 'Add the fair to the plan', action: 'live-add:cap-live-d1-m' } });
    coach = withOffer(coach, 'cap-live-d1-m', 'added');
    expect(coach.items[0].state).toBe('added');
    expect(view(coach)).toMatchObject({ state: 'agree', followUp: 'Alexis has the harvest fair on Saturday at 10am.' });
    coach = withOffer(coach, 'cap-live-d1-m', 'open');
    expect(coach.items[0].state).toBe('suggested');
    expect(view(withOffer(coach, 'cap-live-d1-m', 'dismissed'))).toBeNull();
  });

  it('gives a Coach tab answer its Based on and a Call for a professional, and no "Show the …"', () => {
    const answer = { reply: 'answer', text: 'Whether Mallory is well enough for school tomorrow is a question for Dr. Ortiz.', basedOn: ['Mallory, 6'], callPersonId: 'dr-ortiz', day: null, sure: 'sure', sureNote: '' };
    const coach = withReply(emptyCoach(), capture('cap-live-e1', 'coach', { text: 'Should Mallory stay home?' }), answer);
    const laid = seedWithCoach(seed, 'C-08b', 0, coach);
    const days = coachView({ seed: laid, momentId: 'C-08b', played: 0 }).days;
    const messages = days.flatMap((day) => day.messages);
    const reply = messages.find((message) => message.id === 'cap-live-e1-m');
    expect(reply.basedOn).toBeTruthy();
    expect((reply.actions ?? []).map((action) => action.action)).toEqual(['call:northside']);
    expect(messages.flatMap((message) => message.actions ?? []).filter((action) => action.action.includes('cap-live'))).toEqual([]);
  });

  it('writes a decline card once, as asking, so a reload or a second tab never asks again', () => {
    let coach = withAskingCard(emptyCoach(), { requestKey: 'req-edward-thu', revision: 1, item: 'thu-pickup-mallory', at });
    expect(hasCard(coach, 'req-edward-thu', 1)).toBe(true);
    expect(withAskingCard(coach, { requestKey: 'req-edward-thu', revision: 1, item: 'thu-pickup-mallory', at }).cards).toHaveLength(1);
    expect(hasCard(coach, 'req-edward-thu', 2)).toBe(false);
    const card = {
      day: { week: 0, day: 'thu', time: null }, text: 'Edward can\'t get Mallory at 2:30pm this Thursday. I\'d pick Mallory up yourself.',
      button: { type: 'take-it', item: 'thu-pickup-mallory', label: 'Pick Mallory up yourself', followUp: 'Mallory comes home with you.' },
      backups: [], message: 'Edward can\'t get Mallory this Thursday.',
    };
    coach = withCardReply(coach, cardId('req-edward-thu', 1), card);
    expect(coach.cards[0].state).toBe('ready');
    const cardAnswers = { [`live-${cardId('req-edward-thu', 1)}`]: 'agree' };
    const laid = seedWithCoach(seed, 'C-02', 0, coach, { cardAnswers });
    expect(momentAt(laid, 'C-02', 0).find.item('thu-pickup-mallory')).toMatchObject({ owner: 'charlotte', status: null });
    expect(documentProblems(buildDocument({ ...freshDocument(seed, 'C-02'), coach }), seed)).toEqual([]);
  });

  it('passes the document checks with coach records, and refuses records out of shape or over a cap', () => {
    const coach = withReply(emptyCoach(), capture('cap-live-f1'), readBack([yoga, fair]));
    const document = buildDocument({ ...freshDocument(seed, 'C-01'), coach });
    expect(documentProblems(document, seed)).toEqual([]);
    expect(documentProblems({ ...document, coach: { ...coach, extra: [] } }, seed)).toContain('Unexpected coach key: extra.');
    expect(documentProblems({ ...document, coach: { ...coach, items: [{ id: 'x' }] } }, seed)).toContain('coach.items is not in its shape.');
    const many = { ...coach, cards: Array.from({ length: COACH_CAPS.cards + 1 }, (_, n) => ({ id: `decline-r-${n}`, requestKey: 'r', revision: n, item: 'i', state: 'asking' })) };
    expect(documentProblems({ ...document, coach: many }, seed)).toContain(`coach.cards holds more than ${COACH_CAPS.cards}.`);
    // Without coach records the document is the one saved before stage 4.
    expect(Object.keys(buildDocument({ ...freshDocument(seed, 'C-01'), coach: emptyCoach() }))).not.toContain('coach');
  });

  it('stays under 64 KB with every coach cap filled on top of the largest document', () => {
    const long = (n) => 'x'.repeat(n);
    const time = { week: 0, day: 'thu', time: '15:30' };
    const id = (n) => `cap-live-${String(n).padStart(12, '0')}`;
    const full = {
      captures: Array.from({ length: COACH_CAPS.captures }, (_, n) => ({ id: id(n), at: time, entry: 'photo', surface: 'game-plan', text: long(COACH_TEXT_MAX), hadImage: true, sourceName: long(L.source) })),
      items: Array.from({ length: COACH_CAPS.items }, (_, n) => ({ id: `${id(n)}-i10`, capture: id(n), children: ['mallory', 'alexis'], title: long(L.title), time, joins: 'suggested', state: 'suggested', sure: 'unsure', sureNote: long(L.line) })),
      messages: Array.from({ length: COACH_CAPS.messages }, (_, n) => ({ id: `${id(n)}-m`, n, capture: id(n), kind: 'read-back', surface: 'today', text: long(L.text), question: long(L.line), basedOn: Array.from({ length: L.basedOn }, () => long(L.line)), callPersonId: null, day: time, sure: 'unsure', sureNote: long(L.line), offer: { label: long(L.label), after: long(L.line), state: 'open' } })),
      cards: Array.from({ length: COACH_CAPS.cards }, (_, n) => ({
        id: `decline-${long(60)}-${n}`, n, requestKey: long(60), revision: n, item: long(60), at: time, state: 'ready', day: time, text: long(L.line),
        button: { type: 'move-mine', item: long(60), to: time, label: long(L.label), followUp: long(L.line) },
        backups: [0, 1].map(() => ({ type: 'move-mine', item: long(60), to: time, label: long(L.label), followUp: long(L.line), coachLine: long(L.line) })),
        message: long(L.text),
      })),
    };
    expect(coachProblemsOf(full)).toEqual([]);
    // The largest document the earlier stages write: the latest moment with every item ticked, taken
    // out, opened and given a note as long as a coach line, every coach card answered, every run's
    // leaving time changed, three things added to each child's checklist, and every chat and group seen.
    const items = seed.planItems.map((item) => item.id);
    const largest = seedableMoments(seed).map((momentId) => buildDocument({
      ...freshDocument(seed, momentId),
      played: 99,
      at: '23:59',
      today: {
        ticks: Object.fromEntries(items.map((entry) => [entry, true])),
        removed: Object.fromEntries(items.map((entry) => [entry, true])),
        added: Object.fromEntries(seed.children.map((child) => [child.id, [long(60), long(60), long(60)]])),
        reminders: Object.fromEntries(seed.reminders.map((entry) => [entry.id, long(L.line)])),
        cardAnswers: Object.fromEntries(seed.coachCards.map((card) => [card.id, 'agree'])),
        leaveOverrides: Object.fromEntries(seed.runs.map((run) => [run.id, '23:59'])),
      },
      gamePlan: { opened: items, notes: Object.fromEntries(items.map((entry) => [entry, long(L.line)])) },
      team: { seen: Object.fromEntries([...seed.chats, ...seed.groups].map((entry) => [entry.id, 99])) },
      kids: { opened: seed.children.map((child) => child.id) },
    })).reduce((a, b) => (JSON.stringify(a).length >= JSON.stringify(b).length ? a : b));
    const document = { ...largest, coach: full };
    const bytes = new TextEncoder().encode(JSON.stringify(document)).length;
    expect(bytes).toBeLessThan(MAX_DOCUMENT_BYTES);
    expect(documentProblems(document, seed)).toEqual([]);
  });
});
