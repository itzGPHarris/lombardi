import { describe, expect, it } from 'vitest';
import { initialSession, momentState, sessionReducer } from '../../src/demo/session.js';
import { persistedSlice, restoreSession } from '../../src/live/persisted.js';
import { withLiveMode } from '../../src/live/reducer.js';
import { documentProblems, freshDocument, seedableMoments } from '../../src/live/document.js';
import seed from '../../src/data/households/charlotte.json';

// What live mode saves and how a saved household comes back (spec §21, issue B2).
const reducer = withLiveMode(sessionReducer);

describe('the persisted slice', () => {
  it('is the fresh document for every moment the seed holds', () => {
    for (const momentId of seedableMoments(seed)) {
      expect(persistedSlice(momentState('charlotte', momentId))).toEqual(freshDocument(seed, momentId));
    }
  });

  it('passes the function\'s checks for every moment', () => {
    for (const momentId of seedableMoments(seed)) expect(documentProblems(freshDocument(seed, momentId), seed)).toEqual([]);
  });

  it('changes when she ticks, adds a note or a step plays, and not when she opens a tab or a sheet', () => {
    const start = momentState('charlotte', 'C-04');
    const moved = reducer(reducer(start, { type: 'OPEN_TAB', tab: 'team' }), { type: 'TODAY', action: { type: 'OPEN_SHEET', sheet: 'leave' } });
    expect(persistedSlice(moved)).toEqual(persistedSlice(start));
    const ticked = reducer(start, { type: 'TODAY', action: { type: 'TICK', row: 'r1', ticked: false } });
    expect(persistedSlice(ticked).today.ticks).toEqual({ r1: true });
    const noted = reducer(start, { type: 'GAME_PLAN', action: { type: 'SAVE_NOTE', id: 'fri-tutoring-mallory', text: 'Bring the folder' } });
    expect(persistedSlice(noted).gamePlan.notes).toEqual({ 'fri-tutoring-mallory': 'Bring the folder' });
    const played = reducer(start, { type: 'STEP', trigger: 'review-add:tue-tutoring-second' });
    expect(persistedSlice(played).played).toBe(1);
  });

  it('refuses a document with an unknown moment, a wrong shape or too much in it', () => {
    const document = freshDocument(seed, 'C-03');
    expect(documentProblems({ ...document, momentId: 'C-14' }, seed)).toContain('Unknown moment: C-14.');
    expect(documentProblems({ ...document, extra: true }, seed)).toContain('Unexpected key: extra.');
    expect(documentProblems({ ...document, seedId: 'calypso' }, seed)).toContain('Wrong seed: calypso.');
    expect(documentProblems({ ...document, gamePlan: { notes: { x: 'y'.repeat(70000) }, opened: [] } }, seed)).toContain('The document is too large.');
    expect(documentProblems('nonsense', seed)).toEqual(['The document is not an object.']);
  });
});

describe('restoring a saved household', () => {
  it('comes back where it was saved, with her ticks, notes and steps', () => {
    let session = reducer(momentState('charlotte', 'C-04'), { type: 'STEP', trigger: 'review-add:tue-tutoring-second' });
    session = reducer(session, { type: 'GAME_PLAN', action: { type: 'SAVE_NOTE', id: 'fri-tutoring-mallory', text: 'Bring the folder' } });
    session = reducer(session, { type: 'TODAY', action: { type: 'TICK', row: 'r1', ticked: false } });
    const saved = JSON.parse(JSON.stringify(persistedSlice(session)));

    const afterReload = reducer(initialSession(), { type: 'SET_COACH_MODE', mode: 'live' });
    const restored = reducer(afterReload, { type: 'LOAD_SAVED', document: saved });
    expect(restored).toMatchObject({ momentId: 'C-04', played: 1, coachMode: 'live', tab: 'game-plan', stack: [] });
    expect(restored.gamePlan.notes).toEqual({ 'fri-tutoring-mallory': 'Bring the folder' });
    expect(restored.today.ticks).toEqual({ r1: true });
    expect(persistedSlice(restored)).toEqual(saved);
  });

  it('keeps her first board once she has finished onboarding in C-00', () => {
    const finished = reducer(initialSession(), { type: 'FINISH_ONBOARDING' });
    const saved = persistedSlice(finished);
    expect(saved.finishedOnboarding).toBe(true);
    const restored = restoreSession(saved, initialSession());
    expect(restored).toMatchObject({ momentId: 'C-00', onboarding: null, still: null, tab: 'today' });
  });

  it('starts onboarding again when it was saved part-way through', () => {
    expect(persistedSlice(initialSession()).finishedOnboarding).toBe(false);
    expect(restoreSession(persistedSlice(initialSession()), initialSession()).onboarding).not.toBeNull();
  });

  it('returns to the seed at the current moment when she leaves live mode', () => {
    let session = reducer(momentState('charlotte', 'C-03', { coachMode: 'live' }), { type: 'TODAY', action: { type: 'TICK', row: 'r1', ticked: false } });
    session = reducer(session, { type: 'RETURN_TO_SCRIPTED' });
    expect(session).toMatchObject({ momentId: 'C-03', coachMode: 'scripted' });
    expect(session.today.ticks).toEqual({});
  });

  it('passes every other action straight to the scripted reducer', () => {
    const start = initialSession();
    for (const action of [{ type: 'JUMP', momentId: 'C-03' }, { type: 'RESET' }, { type: 'OPEN_SWITCHER' }]) {
      expect(reducer(start, action)).toEqual(sessionReducer(start, action));
    }
  });
});
