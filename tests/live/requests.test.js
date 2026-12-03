import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { momentState, sessionReducer } from '../../src/demo/session.js';
import { momentAt } from '../../src/demo/tabs.js';
import { withLiveMode, playsNextInLive } from '../../src/live/reducer.js';
import {
  answerNotification, liveCard, liveRecipientView, linkFor, makeToken, requestRow, scriptedOutcome,
  seedWithLiveAnswers, smsHref, tokenHash, TOKEN_PATTERN,
} from '../../src/live/requests.js';
import { startWatching } from '../../src/live/useLiveRequests.js';
import * as words from '../../src/copy/requests.js';
import seed from '../../src/data/households/charlotte.json';

// Live requests (spec §9 and §21, issue B4), offline: what her Send writes, how an answer reaches her
// plan and what she hears, the recipient's card, the link and the text she sends, and the Realtime
// watcher's start and stop. tests/policies/requests.policies.js checks the database's side.

const reducer = withLiveMode(sessionReducer);
const fixtures = readFileSync(new URL('../../docs/story-fixtures.md', import.meta.url), 'utf8');

const thursday = (overrides = {}) => ({
  id: 'row-1',
  request_key: 'req-edward-thu',
  personId: 'edward',
  items: ['thu-pickup-alexis-early', 'thu-pickup-mallory'],
  lines: requestRow({ seed, momentId: 'C-02', played: 0, requestId: 'req-edward-thu', text: 'x' }).lines,
  sender_name: 'Charlotte',
  heading: 'Charlotte is asking you to pick Alexis and Mallory up this Thursday.',
  text: 'Hi Edward',
  sent: { week: 0, day: 'mon', time: '06:40' },
  state: 'sent',
  answers: {},
  revision: 0,
  ...overrides,
});
const at = { week: 0, day: 'mon', time: '06:40' };
const answered = (answers, revision = 1) => thursday({
  answers: Object.fromEntries(Object.entries(answers).map(([item, answer]) => [item, typeof answer === 'string' ? { answer, note: null, at } : { ...answer, at }])),
  state: Object.values(answers).some((entry) => (entry.answer ?? entry) === 'no') ? 'declined' : 'accepted',
  revision,
});
const both = { 'thu-pickup-alexis-early': 'yes', 'thu-pickup-mallory': 'yes' };

// Charlotte in live mode at C-02, after she has sent the request.
const liveAtSent = () => ({ ...momentState('charlotte', 'C-02', { coachMode: 'live' }), played: 1 });

describe('what her Send writes', () => {
  it('holds exactly what she sent: her edited text, the heading and each item as the recipient reads them', () => {
    const row = requestRow({ seed, momentId: 'C-02', played: 0, requestId: 'req-edward-thu', text: 'Can you do both?' });
    expect(row).toMatchObject({
      request_key: 'req-edward-thu',
      personId: 'edward',
      sender_name: 'Charlotte',
      heading: 'Charlotte is asking you to pick Alexis and Mallory up this Thursday.',
      text: 'Can you do both?',
      items: ['thu-pickup-alexis-early', 'thu-pickup-mallory'],
      channel: 'in-mvp',
      sent: { week: 0, day: 'mon', time: '06:40' },
    });
    expect(row.lines.map((line) => line.label)).toEqual([
      'Pick Alexis up at Cedar Grove Elementary, 1:30pm',
      'Pick Mallory up at Westview Kindergarten, 2:30pm',
    ]);
    expect(row.lines.every((line) => line.time.day === 'thu')).toBe(true);
  });

  it('writes nothing for a request handed to another app', () => {
    expect(requestRow({ seed, momentId: 'C-03', played: 0, requestId: 'wa-carpool-yes', text: 'x' })).toBeNull();
  });

  it('draws a child the words don\'t name as a chip, by name, as the fixtures do for Ms. Reyes', () => {
    const row = requestRow({ seed, momentId: 'C-06b', played: 0, requestId: 'req-reyes-fri', text: 'x' });
    expect(row.channel).toBe('text-link');
    expect(row.lines[0].chips).toEqual(['Mallory']);
  });
});

describe('the link and the text she sends herself', () => {
  it('makes a token of 256 random bits as 43 base64url characters, never the same twice', () => {
    const one = makeToken();
    expect(one).toMatch(TOKEN_PATTERN);
    expect(one).not.toBe(makeToken());
    expect(makeToken((bytes) => bytes.fill(255))).toBe('_'.repeat(42) + '8');
  });

  it('puts the token after the #, so it never reaches the server', () => {
    expect(linkFor('https://deploy-preview-1--mvp-lombardi.netlify.app', 'abc')).toBe('https://deploy-preview-1--mvp-lombardi.netlify.app/r#abc');
  });

  it('keeps only the token\'s SHA-256', async () => {
    expect(await tokenHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('hands Messages the fixtures\' words for the text to Ms. Reyes in C-06b, with the link', () => {
    expect(fixtures).toContain(`> ${words.textMessage} mvp.example/r/k7m2`);
    const href = smsHref('707-555-0103', 'https://example.invalid/r#tok');
    expect(href.startsWith('sms:7075550103?&body=')).toBe(true);
    expect(decodeURIComponent(href.split('body=')[1])).toBe(`${words.textMessage} https://example.invalid/r#tok`);
  });
});

describe('an answer on her plan', () => {
  const itemAt = (rows, momentId, played, id) => momentAt(seedWithLiveAnswers(seed, momentId, played, rows), momentId, played).find.item(id);

  it('leaves the seed untouched until someone answers', () => {
    expect(seedWithLiveAnswers(seed, 'C-02', 1, [thursday()])).toBe(seed);
  });

  it('shows a yes as the person\'s, accepted, and a no as declined, as the seed\'s own answer steps do', () => {
    const rows = [answered({ 'thu-pickup-alexis-early': 'yes', 'thu-pickup-mallory': 'no' })];
    expect(itemAt(rows, 'C-02', 1, 'thu-pickup-alexis-early')).toMatchObject({ owner: 'edward', status: { state: 'accepted', person: 'edward' } });
    expect(itemAt(rows, 'C-02', 1, 'thu-pickup-mallory').status).toEqual({ state: 'declined', person: 'edward' });
  });

  it('shows a note with a yes under the item with the Updated mark, and changes nothing else', () => {
    const rows = [answered({ 'thu-pickup-mallory': { answer: 'yes', note: 'Running ten minutes late.' } })];
    const item = itemAt(rows, 'C-02', 1, 'thu-pickup-mallory');
    expect(item.answerNote).toBe('Running ten minutes late.');
    expect(item.marks).toEqual([{ kind: 'updated' }]);
    expect(item.time).toEqual(momentAt(seed, 'C-02', 1).find.item('thu-pickup-mallory').time);
  });

  it('matches the scripted step when the answer is the one the fixtures write, and a decline branch when the moment scripts one', () => {
    expect(scriptedOutcome(seed, 'C-02', 1, answered(both))).toEqual({ step: true });
    expect(scriptedOutcome(seed, 'C-02', 1, answered({ ...both, 'thu-pickup-mallory': 'no' }))).toBeNull();
    const reyes = (answer) => ({ request_key: 'req-reyes-fri', items: ['fri-tutoring-mallory'], answers: { 'fri-tutoring-mallory': { answer, note: null } } });
    expect(scriptedOutcome(seed, 'C-06b', 1, reyes('yes'))).toEqual({ step: true });
    expect(scriptedOutcome(seed, 'C-06b', 1, reyes('no'))).toEqual({ branch: 'reyes-no' });
  });

  it('says what she hears in the fixtures\' words', () => {
    expect(answerNotification(seed, 'C-02', 1, answered(both))).toBe('Edward: yes to both pickups this Thursday.');
    expect(answerNotification(seed, 'C-02', 1, answered({ ...both, 'thu-pickup-mallory': 'no' }))).toBe("Edward can't do this Thursday.");
    expect(answerNotification(seed, 'C-02', 1, answered(both, 2), 1)).toBe('Edward changed his answer for this Thursday.');
  });
});

describe('the session in live mode', () => {
  it('raises nothing on the first read, then plays the scripted step for the fixtures\' answer', () => {
    let session = reducer(liveAtSent(), { type: 'LIVE_REQUESTS', rows: [thursday()], accounts: ['charlotte', 'edward'], initial: true });
    expect(session.arrival).toBeNull();
    expect(session.played).toBe(1);
    session = reducer(session, { type: 'LIVE_REQUESTS', rows: [answered(both)], accounts: ['charlotte', 'edward'] });
    expect(session.played).toBe(2);
    expect(session.arrival.text).toBe('Edward: yes to both pickups this Thursday.');
  });

  it('shows an answer the moment doesn\'t script through the overlay, with its notification, and a changed answer', () => {
    let session = reducer(liveAtSent(), { type: 'LIVE_REQUESTS', rows: [thursday()], initial: true });
    session = reducer(session, { type: 'LIVE_REQUESTS', rows: [answered({ ...both, 'thu-pickup-mallory': 'no' })] });
    expect(session.played).toBe(1);
    expect(session.arrival.text).toBe("Edward can't do this Thursday.");
    session = reducer(session, { type: 'LIVE_REQUESTS', rows: [answered(both, 2)] });
    expect(session.arrival.text).toBe('Edward changed his answer for this Thursday.');
  });

  it('takes the moment\'s decline branch for a no it scripts', () => {
    const start = { ...momentState('charlotte', 'C-06b', { coachMode: 'live' }), played: 1 };
    const row = { id: 'r', request_key: 'req-reyes-fri', personId: 'ms-reyes', items: ['fri-tutoring-mallory'], lines: [], state: 'declined', revision: 1, answers: { 'fri-tutoring-mallory': { answer: 'no', note: null } } };
    const session = reducer(reducer(start, { type: 'LIVE_REQUESTS', rows: [{ ...row, revision: 0, answers: {} }], initial: true }), { type: 'LIVE_REQUESTS', rows: [row] });
    expect(session.today.branch).toBe('reyes-no');
  });

  it('ignores live requests in the scripted demo', () => {
    const scripted = { ...momentState('charlotte', 'C-02'), played: 1 };
    expect(reducer(scripted, { type: 'LIVE_REQUESTS', rows: [answered(both)] })).toBe(scripted);
  });

  it('hides View as in live mode, even for a moment that opens on the recipient\'s side', () => {
    const live = reducer(momentState('charlotte', 'C-03', { coachMode: 'live' }), { type: 'JUMP', momentId: 'C-04b' });
    expect(live.viewAs).toBeNull();
    const scripted = reducer(momentState('charlotte', 'C-03'), { type: 'JUMP', momentId: 'C-04b' });
    expect(scripted.viewAs).toBe('edward');
  });

  it('plays the answer of someone with no test account from Play the next step, and not Edward\'s', () => {
    const atMinJung = { ...momentState('charlotte', 'C-06', { coachMode: 'live' }), played: 3, liveRequests: { rows: [], accounts: ['charlotte', 'edward'] } };
    expect(playsNextInLive(atMinJung)).toBe(true);
    expect(reducer(atMinJung, { type: 'NEXT_STEP' }).played).toBe(4);
    const minJungSignedIn = { ...atMinJung, liveRequests: { rows: [], accounts: ['charlotte', 'edward', 'min-jung'] } };
    expect(playsNextInLive(minJungSignedIn)).toBe(false);
    expect(playsNextInLive({ ...momentState('charlotte', 'C-02', { coachMode: 'live' }), played: 1, liveRequests: { rows: [], accounts: ['charlotte', 'edward'] } })).toBe(false);
  });
});

describe('the recipient\'s side, from rows alone', () => {
  it('draws his Today at the time she sent it, as the fixtures write C-02', () => {
    const view = liveRecipientView([thursday()], { name: 'Edward' }, seed);
    expect(view.dateline.text).toBe('Monday morning, Oct. 12');
    expect(view.person.initial).toBe('E');
    const [card] = view.cards;
    expect(card).toMatchObject({ live: true, heading: thursday().heading, sent: 'Sent 6:40am', answered: false });
    expect(card.rows.map((row) => row.day)).toEqual(['This Thursday', 'This Thursday']);
    expect(card.words.addNote).toBe('Add a note for Charlotte');
  });

  it('shows his answers and his note once he has answered', () => {
    const card = liveCard(answered({ 'thu-pickup-alexis-early': 'yes', 'thu-pickup-mallory': { answer: 'yes', note: 'Lunch after.' } }), at, seed.meta.demoWeekStart);
    expect(card.answered).toBe(true);
    expect(card.rows.map((row) => row.answer)).toEqual([words.yesICan, words.yesICan]);
    expect(card.yourNote).toBe('Your note: Lunch after.');
  });

  it('uses the web page\'s words on the page a link opens', () => {
    const card = liveCard({ ...thursday(), senderName: 'Charlotte', sender_name: undefined }, at, seed.meta.demoWeekStart, { web: true });
    expect(card.words.after).toBe(words.afterAnsweringWeb);
    expect(card.words.noMvpNeeded).toBe(words.noMvpNeeded);
  });
});

describe('the Realtime watcher', () => {
  const fakes = () => {
    const listeners = { doc: new Map(), win: new Map() };
    const target = (map) => ({ addEventListener: (type, fn) => map.set(type, fn), removeEventListener: (type) => map.delete(type) });
    const doc = { ...target(listeners.doc), visibilityState: 'visible' };
    const win = target(listeners.win);
    return { listeners, doc, win, setTimer: (fn) => { fn(); return 1; }, clearTimer: () => {} };
  };

  it('reads once subscribed and after every change, and stops everything when stopped', async () => {
    const env = fakes();
    let change;
    const remove = vi.fn();
    const open = vi.fn(async (refresh) => { change = refresh; return remove; });
    const read = vi.fn(async () => 'rows');
    const onRows = vi.fn();
    const stop = startWatching({ open, read, onRows, onError: () => {}, ...env });
    await Promise.resolve();
    change();
    await vi.waitFor(() => expect(onRows).toHaveBeenCalledWith('rows', true));
    change();
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith('rows', false));
    env.listeners.doc.get('visibilitychange')();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3));
    stop();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(env.listeners.doc.size + env.listeners.win.size).toBe(0);
    change();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('removes a channel that opens after it was stopped, and reports a read that fails', async () => {
    const env = fakes();
    const remove = vi.fn();
    let resolve;
    const stop = startWatching({ open: () => new Promise((done) => { resolve = done; }), read: async () => [], onRows: () => {}, onError: () => {}, ...env });
    stop();
    resolve(remove);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));

    const onError = vi.fn();
    startWatching({ open: async (refresh) => { refresh(); return () => {}; }, read: async () => { throw new Error('down'); }, onRows: () => {}, onError, ...fakes() });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
  });
});
