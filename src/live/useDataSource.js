import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { sourceFor } from './source.js';
import { persistedSlice } from './persisted.js';
import { householdById } from '../demo/households.js';

// Connects the household session to its data source (spec §21, issue B2). In the scripted demo it
// does nothing at all: it calls no source, sets no timer and adds no listener. In live mode it loads
// the household when live mode is chosen, seeding C-01 when the test household doesn't exist yet,
// hands every change to what is saved to the source, which debounces the writes, and writes anything
// queued before the page closes.
//
// It doesn't list which actions write. It compares what is saved before and after each change, so
// an action that changes nothing saved, such as opening a tab, never writes, and an action added
// later that changes saved state can't be missed.

// Where a new test household starts (spec §21, "Where a live household starts").
export const LIVE_START_MOMENT = 'C-01';

export function useDataSource(session, dispatch, { source: given } = {}) {
  const live = session.coachMode === 'live';
  const source = given ?? sourceFor(session.coachMode);
  const status = useSyncExternalStore(source.onStatus, source.status, source.status);
  const loaded = useRef(false);
  const { householdId } = session;

  // Choosing live mode loads the household from the database.
  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    loaded.current = false;
    source.open(householdId)
      .then((document) => document ?? source.seed(householdId, LIVE_START_MOMENT))
      .then((document) => {
        if (cancelled) return;
        loaded.current = true;
        dispatch({ type: 'LOAD_SAVED', document });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [live, householdId, source, dispatch]);

  // Every change to what is saved goes to the source once the household has loaded, so the scripted
  // state that was showing when live mode was chosen is never written over the database.
  const slice = useMemo(() => (live ? persistedSlice(session) : null), [live, session]);
  useEffect(() => {
    if (slice && loaded.current) source.save(householdId, slice);
  }, [slice, householdId, source]);

  // A reload straight after a tap keeps it.
  useEffect(() => {
    if (!live) return undefined;
    const onHide = () => { source.flush(); };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [live, source]);

  // Start this moment again: the same jump or Reset the scripted demo uses, then the database is
  // re-seeded from that moment's scripted state (spec §21, "Jumping and resetting").
  const startAgain = useCallback((momentId) => {
    dispatch(momentId ? { type: 'JUMP', momentId } : { type: 'RESET' });
    source.seed(householdId, momentId ?? householdById(householdId).seed.moments[0].id).catch(() => {});
  }, [dispatch, source, householdId]);

  // Choosing live mode in the debug menu (spec §21, "Turning it on").
  const chooseLive = useCallback(() => dispatch({ type: 'SET_COACH_MODE', mode: 'live' }), [dispatch]);

  // Leaving live mode writes anything queued, then returns to the seed at the current moment.
  const returnToScripted = useCallback(() => {
    source.flush();
    source.reset();
    loaded.current = false;
    dispatch({ type: 'RETURN_TO_SCRIPTED' });
  }, [dispatch, source]);

  return { live, status, chooseLive, startAgain, returnToScripted };
}
