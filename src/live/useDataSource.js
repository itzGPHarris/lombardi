import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { sourceFor } from './source.js';
import { persistedSlice } from './persisted.js';
import { auth as defaultAuth } from './auth.js';
import { householdById } from '../demo/households.js';

// Connects the household session to its data source (spec §21, issues B2 and B3). In the scripted
// demo it does nothing at all: it calls no source, sets no timer and adds no listener. In live mode
// it waits for a test account to sign in from the debug menu, then loads that account's household,
// seeding it where the household starts when it has no plan yet. It hands every change to what is
// saved to the source, which debounces the writes, and writes anything queued before the page closes.
//
// It doesn't list which actions write. It compares what is saved before and after each change, so
// an action that changes nothing saved, such as opening a tab, never writes, and an action added
// later that changes saved state can't be missed.

// Where a live household starts when the database doesn't say (spec §21, "Where a live household starts").
export const LIVE_START_MOMENT = 'C-01';

export function useDataSource(session, dispatch, { source: given, auth = defaultAuth } = {}) {
  const live = session.coachMode === 'live';
  const source = given ?? sourceFor(session.coachMode);
  const sourceStatus = useSyncExternalStore(source.onStatus, source.status, source.status);
  const account = useSyncExternalStore(auth.onAccount, auth.account, auth.account);
  const [signInFailed, setSignInFailed] = useState(false);
  const loaded = useRef(false);
  const { householdId } = session;
  const signedIn = live && account !== null;

  // Signing in loads the account's household from the database.
  useEffect(() => {
    if (!signedIn) return undefined;
    let cancelled = false;
    loaded.current = false;
    source.open(householdId)
      .then((document) => document ?? source.seed(householdId, source.startMoment?.() ?? LIVE_START_MOMENT))
      .then((document) => {
        if (cancelled) return;
        loaded.current = true;
        dispatch({ type: 'LOAD_SAVED', document });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [signedIn, account, householdId, source, dispatch]);

  // Every change to what is saved goes to the source once the household has loaded, so the scripted
  // state that was showing when live mode was chosen is never written over the database.
  const slice = useMemo(() => (signedIn ? persistedSlice(session) : null), [signedIn, session]);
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

  // Choosing live mode in the debug menu shows the test accounts (spec §21, "Turning it on").
  const chooseLive = useCallback(() => dispatch({ type: 'SET_COACH_MODE', mode: 'live' }), [dispatch]);

  // One button for each test account. A refused sign-in shows that live mode can't reach the database.
  const signIn = useCallback((accountId) => {
    setSignInFailed(false);
    auth.signIn(accountId).catch(() => setSignInFailed(true));
  }, [auth]);

  // Leaving live mode writes anything queued, signs out and returns to the seed at the current moment.
  const returnToScripted = useCallback(() => {
    const written = source.flush();
    source.reset();
    loaded.current = false;
    setSignInFailed(false);
    Promise.resolve(written).finally(() => auth.signOut());
    dispatch({ type: 'RETURN_TO_SCRIPTED' });
  }, [dispatch, source, auth]);

  const status = live && signInFailed ? 'unreachable' : sourceStatus;
  return { live, status, account: live ? account : null, chooseLive, signIn, startAgain, returnToScripted };
}
