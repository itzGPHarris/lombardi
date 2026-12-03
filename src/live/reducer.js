import { householdById } from '../demo/households.js';
import { momentState } from '../demo/session.js';
import { nextStep, playsFromPresenter } from '../demo/steps.js';
import { restoreSession } from './persisted.js';
import { answerNotification, answersOf, scriptedOutcome } from './requests.js';
import { emptyCoach } from './document.js';
import { hasCard, withAskingCard, withCardReply, withItemState, withOffer, withReply } from './coachItems.js';

// Live mode's session actions, wrapped around the household session's reducer so the scripted demo's
// reducer stays exactly as it was (spec §21, issues B2 and B4). Every other action passes through.
//
// LOAD_SAVED replaces the session with a household loaded or seeded from the database.
// RETURN_TO_SCRIPTED leaves live mode and returns to the seed at the current moment (spec §21,
// "Turning it on").
// LIVE_REQUESTS holds the requests she has sent in this moment, as the database has them, and what
// she hears when an answer arrives (issue B4). An answer that matches the moment's next scripted
// answer plays that step, so her plan changes exactly as the fixtures write it. A no that the moment
// scripts a decline branch for takes that branch, which brings its coach card back. Every other answer
// shows through the overlay App lays over the seed (src/live/requests.js, seedWithLiveAnswers).
// NEXT_STEP in live mode also plays the answer of someone with no test account, such as Min-jung in
// C-06, because View as is hidden there and the moment would otherwise stall (spec §21, "Scripted
// steps in live mode").
//
// The data mode is held in the session's coachMode field, which already carries over a jump and
// already holds 'scripted' or 'live'. The name predates live mode covering more than the coach, and
// renaming it waits until tests/session.test.js may change.

// Whether Play the next step plays the next step in live mode: a step with no tap of hers, as in the
// scripted demo, or an answer to a request in MVP from someone with no test account.
export function playsNextInLive(session) {
  const step = nextStep(session.momentId, session.played);
  if (playsFromPresenter(step)) return true;
  if (step?.kind !== 'answer') return false;
  const requestId = step.trigger.slice('answer:'.length);
  const request = householdById(session.householdId).seed.requests.find((entry) => entry.id === requestId);
  const accounts = session.liveRequests?.accounts ?? null;
  return Boolean(request && request.channel === 'in-mvp' && accounts && !accounts.includes(request.to));
}

function liveRequests(state, action, reducer) {
  const previous = state.liveRequests?.rows ?? [];
  let next = { ...state, liveRequests: { rows: action.rows, accounts: action.accounts ?? [] } };
  if (action.initial) return next;
  const { seed } = householdById(state.householdId);
  for (const row of action.rows) {
    const before = previous.find((entry) => entry.id === row.id)?.revision ?? 0;
    if ((row.revision ?? 0) <= before) continue;
    const outcome = before === 0 ? scriptedOutcome(seed, next.momentId, next.played, row) : null;
    if (outcome?.step) {
      // The step brings its own notification, the fixtures' words for that answer.
      next = reducer(next, { type: 'STEP', trigger: `answer:${row.request_key}` });
      continue;
    }
    if (outcome?.branch) next = { ...next, today: { ...next.today, branch: outcome.branch } };
    // A no the moment scripts no decline for: the live coach writes the coach card (issue B20).
    const declined = answersOf(row).find((entry) => entry.answer === 'no');
    if (!outcome && declined && !hasCard(next.coach, row.request_key, row.revision ?? 0)) {
      const waiting = next.coachLive?.declines ?? [];
      next = { ...next, coachLive: { ...next.coachLive, declines: [...waiting, { requestKey: row.request_key, revision: row.revision ?? 0, item: declined.item }] } };
    }
    const text = answerNotification(seed, next.momentId, next.played, row, before);
    if (text) next = { ...next, arrival: { text, key: `live:${row.id}:${row.revision}` } };
  }
  return next;
}

// View as is hidden in live mode, because the recipient is another adult on another device (spec §21,
// "A second device replaces View as"). A moment that opens on the recipient's side, such as C-04b,
// opens on her Today instead.
const withoutViewAs = (state) => (state.coachMode === 'live' && state.viewAs ? { ...state, viewAs: null, still: null, tab: 'today' } : state);

export function withLiveMode(reducer) {
  return function liveModeReducer(state, action) {
    return withoutViewAs(reduce(reducer, state, action));
  };
}

// The live coach (issue B5). coach holds the records saved in the plan document
// (src/live/coachItems.js); coachLive holds what lasts only while the page is open: the call she is
// waiting on, a call that failed and can be tried again, the limit notice, a photo waiting in each
// capture bar, and the declines waiting for a coach card.
const coachOf = (state) => ({ ...emptyCoach(), ...(state.coach ?? {}) });
const liveOf = (state) => ({ pending: null, failed: null, notice: false, photos: {}, declines: [], ...(state.coachLive ?? {}) });

function coachAction(state, action) {
  const live = liveOf(state);
  switch (action.type) {
    case 'LIVE_COACH_PHOTO': return { ...state, coachLive: { ...live, photos: { ...live.photos, [action.surface]: action.photo } } };
    case 'LIVE_COACH_PENDING': return {
      ...state,
      coachLive: { ...live, pending: { surface: action.surface, capture: action.capture, preview: action.preview ?? null }, failed: null, photos: { ...live.photos, [action.surface]: null } },
    };
    case 'LIVE_COACH_REPLY': {
      const previews = action.preview ? { ...(live.previews ?? {}), [action.capture.id]: action.preview } : live.previews;
      const next = { ...state, coach: withReply(coachOf(state), action.capture, action.reply), coachLive: { ...live, pending: null, previews } };
      if (action.capture.surface === 'game-plan') return { ...next, gamePlan: { ...next.gamePlan, stripGone: false } };
      return next;
    }
    case 'LIVE_COACH_FAILED': return { ...state, coachLive: { ...live, pending: null, failed: { surface: action.surface, retry: action.retry } } };
    case 'LIVE_COACH_LIMITED': return { ...state, coachLive: { ...live, pending: null, failed: null, notice: true } };
    case 'DISMISS_LIVE_NOTICE': return { ...state, coachLive: { ...live, notice: false } };
    case 'DISMISS_LIVE_FAILED': return { ...state, coachLive: { ...live, failed: null } };
    case 'LIVE_COACH_OFFER': return { ...state, coach: withOffer(coachOf(state), action.messageId, action.state) };
    case 'LIVE_COACH_ITEM': return { ...state, coach: withItemState(coachOf(state), action.itemId, action.state) };
    case 'LIVE_DECLINE_ASKING': return {
      ...state,
      coach: withAskingCard(coachOf(state), action.decline),
      coachLive: { ...live, declines: live.declines.filter((entry) => !(entry.requestKey === action.decline.requestKey && entry.revision === action.decline.revision)) },
    };
    case 'LIVE_DECLINE_CARD': return { ...state, coach: withCardReply(coachOf(state), action.id, action.card) };
    default: return null;
  }
}

function reduce(reducer, state, action) {
  if (action.type.startsWith('LIVE_COACH') || action.type.startsWith('LIVE_DECLINE') || action.type.startsWith('DISMISS_LIVE')) {
    return state.coachMode === 'live' ? coachAction(state, action) ?? state : state;
  }
  switch (action.type) {
    case 'LOAD_SAVED': return restoreSession(action.document, state);
    case 'RETURN_TO_SCRIPTED': return {
      ...momentState(state.householdId, state.momentId, { phoneFrame: state.phoneFrame, coachMode: 'scripted', visit: state.visit }),
      switcherOpen: state.switcherOpen,
    };
    case 'LIVE_REQUESTS': return state.coachMode === 'live' ? liveRequests(state, action, reducer) : state;
    case 'NEXT_STEP': {
      if (state.coachMode !== 'live') return reducer(state, action);
      const step = nextStep(state.momentId, state.played);
      if (step?.kind !== 'answer' || !playsNextInLive(state)) return reducer(state, action);
      return reducer({ ...state, switcherOpen: false }, { type: 'STEP', trigger: step.trigger });
    }
    default: return reducer(state, action);
  }
}
