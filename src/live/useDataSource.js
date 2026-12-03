import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { sourceFor } from './source.js';
import { persistedSlice } from './persisted.js';
import { auth as defaultAuth } from './auth.js';
import { householdById } from '../demo/households.js';
import { requestsDatabase } from './requestsDatabase.js';
import { useIncomingRequests, useSentRequests } from './useLiveRequests.js';
import { linkFor, makeToken, requestRow, sendWrites, smsHref, tokenHash } from './requests.js';
import { playsNextInLive } from './reducer.js';
import { scriptedOutbox } from './OutboxContext.js';
import { askCoach, readPhoto } from './coachClient.js';
import { cardId, hasCard } from './coachItems.js';
import { momentAt } from '../demo/tabs.js';

// Connects the household session to its data source (spec §21, issues B2 and B3). In the scripted
// demo it does nothing at all: it calls no source, sets no timer and adds no listener. In live mode
// it opens a session stored in the browser or waits for a test account's email and password from the
// debug menu, then loads that account's household,
// seeding it where the household starts when it has no plan yet. It hands every change to what is
// saved to the source, which debounces the writes, and writes anything queued before the page closes.
//
// It doesn't list which actions write. It compares what is saved before and after each change, so
// an action that changes nothing saved, such as opening a tab, never writes, and an action added
// later that changes saved state can't be missed.
//
// Since stage 3 (issue B4) it also carries live requests. An adult who is in someone's circle or
// among her people, such as Edward, opens as the recipient: his Today holds the requests sent to him
// and nothing else, and no household is opened or saved for him (Greg, 2 December 2026). A parent's
// Send writes the request as she sent it through the outbox, and the requests she sent are watched
// through Realtime, so an answer reaches her plan without a reload.

// Where a live household starts when the database doesn't say (spec §21, "Where a live household starts").
export const LIVE_START_MOMENT = 'C-01';

export function useDataSource(session, dispatch, { source: given, auth = defaultAuth, requests: api = requestsDatabase } = {}) {
  const live = session.coachMode === 'live';
  const source = given ?? sourceFor(session.coachMode);
  const sourceStatus = useSyncExternalStore(source.onStatus, source.status, source.status);
  const account = useSyncExternalStore(auth.onAccount, auth.account, auth.account);
  // Why the last sign-in failed, 'mismatch' or 'unreachable', or null.
  const [signInError, setSignInError] = useState(null);
  const [signingIn, setSigningIn] = useState(false);
  // True while live mode looks for a session stored in the browser, so the form doesn't flash first.
  const [checking, setChecking] = useState(false);
  const loaded = useRef(false);
  // True once the household has loaded, so the requests she sent start being watched.
  const [ready, setReady] = useState(false);
  // The signed-in adult's member rows where they are not a parent, or null until they are known. Any
  // such row makes them the recipient.
  const [recipientIds, setRecipientIds] = useState(null);
  const [requestsFailed, setRequestsFailed] = useState(false);
  const { householdId } = session;
  const signedIn = live && account !== null;
  const asRecipient = signedIn && recipientIds !== null && recipientIds.length > 0;
  const asParent = signedIn && recipientIds !== null && recipientIds.length === 0;

  // Which side the account is on, from its own member rows.
  useEffect(() => {
    if (!signedIn) return undefined;
    let cancelled = false;
    api.memberIds()
      .then((ids) => { if (!cancelled) setRecipientIds(ids); })
      .catch(() => { if (!cancelled) setRequestsFailed(true); });
    return () => { cancelled = true; setRecipientIds(null); };
  }, [signedIn, account, api]);

  // Choosing live mode opens a session stored in the browser without asking for the password, and
  // shows the form when there is none (spec §21, "Turning it on", issue B14).
  useEffect(() => {
    if (!live || auth.account() !== null) return undefined;
    let cancelled = false;
    setChecking(true);
    auth.restore()
      .catch(() => { if (!cancelled) setSignInError('unreachable'); })
      .finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [live, auth]);

  // Signing in as a parent loads the account's household from the database.
  useEffect(() => {
    if (!asParent) return undefined;
    let cancelled = false;
    loaded.current = false;
    source.open(householdId)
      .then((document) => document ?? source.seed(householdId, source.startMoment?.() ?? LIVE_START_MOMENT))
      .then((document) => {
        if (cancelled) return;
        loaded.current = true;
        dispatch({ type: 'LOAD_SAVED', document });
        setReady(true);
      })
      .catch(() => {});
    return () => { cancelled = true; setReady(false); };
  }, [asParent, account, householdId, source, dispatch]);

  // The requests she sent, watched through Realtime, and the requests sent to the recipient.
  const failed = useCallback(() => setRequestsFailed(true), []);
  useSentRequests({ enabled: asParent && ready, api, seedId: householdId, dispatch, onError: failed });
  const incoming = useIncomingRequests({ enabled: asRecipient, api, memberIds: recipientIds, onError: failed });

  // Every change to what is saved goes to the source once the household has loaded, so the scripted
  // state that was showing when live mode was chosen is never written over the database.
  const slice = useMemo(() => (asParent ? persistedSlice(session) : null), [asParent, session]);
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
  // Her requests are cleared with it, and their links go with them (issue B4).
  const startAgain = useCallback((momentId) => {
    // A recipient's switcher offers no jump or Reset (issue B41), and a recipient's household is never
    // rewritten from his phone.
    if (asRecipient) return;
    dispatch(momentId ? { type: 'JUMP', momentId } : { type: 'RESET' });
    source.seed(householdId, momentId ?? householdById(householdId).seed.moments[0].id).catch(() => {});
    if (asParent) api.clear(householdId).catch(() => setRequestsFailed(true));
  }, [dispatch, source, householdId, api, asParent, asRecipient]);

  // Send on a draft (spec §9). In live mode, when the tap plays the moment's send step, the request is
  // written exactly as she sent it, with the text she edited. A request that goes by text message also
  // gets a link with a token of 256 random bits, whose hash alone is stored, and Send returns the sms:
  // link, which the draft follows in the same tap so the phone's Messages app opens with the fixtures'
  // text and the link filled in. She sends it from there herself: MVP sends nothing (spec §21,
  // standing decision 7).
  const { momentId, played } = session;
  const outbox = useMemo(() => (!asParent ? scriptedOutbox : {
    canSend: (requestId) => sendWrites({ momentId, played, requestId }),
    send({ requestId, text }) {
      if (!sendWrites({ momentId, played, requestId })) return null;
      const { seed } = householdById(householdId);
      const row = requestRow({ seed, momentId, played, requestId, text });
      if (!row) return null;
      let href = null;
      let token = null;
      if (row.channel === 'text-link') {
        token = makeToken();
        const number = seed.people.find((person) => person.id === row.personId)?.contact?.number;
        href = smsHref(number, linkFor(window.location.origin, token));
      }
      (token ? tokenHash(token) : Promise.resolve(null))
        .then((hash) => api.send(householdId, row, { tokenHash: hash }))
        .catch(() => setRequestsFailed(true));
      return href;
    },
  }), [asParent, momentId, played, householdId, api]);

  // The recipient answers each item, with the note in the field (spec §9). The new state arrives
  // through Realtime, and his card shows it at once.
  const { setRows } = incoming;
  const answer = useCallback((requestId, answers, note) => {
    api.answer(requestId, answers, note)
      .then(() => api.memberIds())
      .then((ids) => api.incoming(ids))
      .then(setRows)
      .catch(() => setRequestsFailed(true));
  }, [api, setRows]);

  // Choosing live mode in the debug menu asks for a test account (spec §21, "Turning it on").
  const chooseLive = useCallback(() => dispatch({ type: 'SET_COACH_MODE', mode: 'live' }), [dispatch]);

  // The email and password from the debug menu. A wrong one shows the fixtures' line under the form,
  // and a network failure shows that live mode can't reach the database.
  const signIn = useCallback((email, password) => {
    setSignInError(null);
    setSigningIn(true);
    auth.signIn(email, password)
      .catch((error) => setSignInError(error?.kind === 'mismatch' ? 'mismatch' : 'unreachable'))
      .finally(() => setSigningIn(false));
  }, [auth]);

  // Leaving live mode writes anything queued, signs out and returns to the seed at the current moment.
  const returnToScripted = useCallback(() => {
    const written = source.flush();
    source.reset();
    loaded.current = false;
    setReady(false);
    setRequestsFailed(false);
    setSignInError(null);
    Promise.resolve(written).finally(() => auth.signOut());
    dispatch({ type: 'RETURN_TO_SCRIPTED' });
  }, [dispatch, source, auth]);

  // The live coach (spec §21, issue B5). What she gives the coach goes to netlify/functions/coach.js,
  // and the reply becomes records in her plan document. The scripted step for the capture plays instead
  // once the day's limit is reached, as the limit line says.
  const latest = useRef(session);
  latest.current = session;
  const demoTime = useCallback(() => {
    const current = latest.current;
    const { now } = momentAt(householdById(householdId).seed, current.momentId, current.played);
    return current.at ? { ...now, time: current.at } : now;
  }, [householdId]);
  const coach = useMemo(() => {
    if (!asParent || !ready) return null;
    const scriptedTrigger = { today: 'capture:today', 'game-plan': 'capture:game-plan' };
    const give = async ({ surface, text = '', photo }) => {
      const waiting = photo ?? latest.current.coachLive?.photos?.[surface] ?? null;
      const random = [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(36)).join('');
      const capture = { id: `cap-live-${random}`, at: demoTime(), entry: waiting ? 'photo' : 'typed', surface, text: text.trim(), hadImage: Boolean(waiting) };
      dispatch({ type: 'LIVE_COACH_PENDING', surface, capture, preview: waiting?.preview ?? null });
      const result = await askCoach({ kind: 'give', household: householdId, surface, text: capture.text, image: waiting?.image ?? null }, { source });
      if (result.status === 'ok') dispatch({ type: 'LIVE_COACH_REPLY', capture, reply: result.reply });
      else if (result.status === 'limited') {
        dispatch({ type: 'LIVE_COACH_LIMITED' });
        if (scriptedTrigger[surface]) dispatch({ type: 'STEP', trigger: scriptedTrigger[surface] });
      } else dispatch({ type: 'LIVE_COACH_FAILED', surface, retry: { surface, text: capture.text, photo: waiting } });
    };
    return {
      give,
      retry() {
        const failed = latest.current.coachLive?.failed;
        if (failed) give(failed.retry);
      },
      // Camera and Attach open her device's own picker. The photo waits in the bar as a thumbnail
      // until she gives it to the coach.
      pickPhoto(surface) {
        const input = window.document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return;
          readPhoto(file)
            .then((photo) => dispatch({ type: 'LIVE_COACH_PHOTO', surface, photo }))
            .catch(() => dispatch({ type: 'LIVE_COACH_FAILED', surface, retry: { surface, text: '', photo: null } }));
        };
        input.click();
      },
      dismissNotice: () => dispatch({ type: 'DISMISS_LIVE_NOTICE' }),
      dismissFailed: () => dispatch({ type: 'DISMISS_LIVE_FAILED' }),
    };
  }, [asParent, ready, householdId, source, dispatch, demoTime]);

  // A "No, I can't" the moment scripts no decline for (issue B20). The card is written as asking and
  // saved before the call, so a reload or a second tab finds it and never asks twice.
  const declines = session.coachLive?.declines;
  useEffect(() => {
    if (!asParent || !ready || !declines?.length) return;
    for (const decline of declines) {
      if (hasCard(latest.current.coach, decline.requestKey, decline.revision)) continue;
      dispatch({ type: 'LIVE_DECLINE_ASKING', decline: { ...decline, at: demoTime() } });
      const id = cardId(decline.requestKey, decline.revision);
      new Promise((resolve) => { setTimeout(resolve, 0); })
        .then(() => askCoach({ kind: 'decline', household: householdId, requestKey: decline.requestKey, item: decline.item, revision: decline.revision }, { source }))
        .then((result) => {
          if (result.status === 'limited') dispatch({ type: 'LIVE_COACH_LIMITED' });
          dispatch({ type: 'LIVE_DECLINE_CARD', id, card: result.status === 'ok' ? result.reply.card : null });
        });
    }
  }, [declines, asParent, ready, householdId, source, dispatch, demoTime]);

  const status = live && (signInError === 'unreachable' || requestsFailed) ? 'unreachable' : sourceStatus;
  return {
    live,
    status,
    account: live ? account : null,
    checking: live && checking,
    signingIn,
    signInMismatch: live && signInError === 'mismatch',
    chooseLive,
    signIn,
    startAgain,
    returnToScripted,
    outbox,
    // The recipient's Today, drawn from the requests sent to him (spec §9 and §21).
    recipient: asRecipient && account ? { account, rows: incoming.rows ?? [], answer } : null,
    // The live coach for the capture bars, or null outside live mode (src/live/CoachContext.js).
    coach,
    // Play the next step also plays the answer of someone with no test account in live mode.
    playsNext: live && playsNextInLive(session),
  };
}
