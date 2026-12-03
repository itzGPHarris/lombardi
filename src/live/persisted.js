import { householdById } from '../demo/households.js';
import { emptyGamePlan, emptyToday, momentState, placeFor } from '../demo/session.js';
import { buildDocument, emptyCoach } from './document.js';

// Turns the household session into the document live mode saves, and a saved document back into a
// session (spec §21, issue B2). Only what the household has done is saved. Where she is in the app,
// open sheets, motion flags, the capture bar's text and Undo start fresh, as they do after a jump.

const momentOf = (seed, momentId) => seed.moments.find((moment) => moment.id === momentId);

export function persistedSlice(session) {
  const { seed } = householdById(session.householdId);
  return buildDocument({
    seedId: seed.meta.id,
    fixturesVersion: seed.meta.fixturesVersion,
    momentId: session.momentId,
    played: session.played,
    at: session.at,
    // Onboarding part-way through is not saved, so a reload during C-00 starts it again. Once she
    // reaches her first board, which leaves a moment that opens on the splash with no onboarding and
    // no still screen, that she finished and the plan she kept are saved.
    finishedOnboarding: placeFor(momentOf(seed, session.momentId)?.opensOn).still === 'splash'
      && session.onboarding === null && session.still === null,
    draftOutcome: session.draftOutcome ?? null,
    today: session.today,
    gamePlan: session.gamePlan,
    team: session.team,
    kids: session.kids,
    // The live coach's records (src/live/coachItems.js), only ever held in live mode.
    coach: session.coach ?? null,
  });
}

// The presenter's own choices, which carry over a load as they carry over a jump (src/demo/session.js).
const presenterOf = (state) => ({ phoneFrame: state.phoneFrame, coachMode: state.coachMode, visit: state.visit });

export function restoreSession(document, state) {
  const base = momentState(state.householdId, document.momentId, { ...presenterOf(state), played: document.played, at: document.at });
  const finished = document.finishedOnboarding
    ? { onboarding: null, still: null, tab: 'today', draftOutcome: document.draftOutcome }
    : {};
  return {
    ...base,
    ...finished,
    // The switcher stays open, so the presenter sees live mode come in.
    switcherOpen: state.switcherOpen,
    today: { ...emptyToday(document.today.branch), ...document.today },
    gamePlan: emptyGamePlan(document.gamePlan.opened, document.gamePlan.notes),
    team: { seen: document.team.seen },
    kids: { opened: document.kids.opened },
    coach: document.coach ?? emptyCoach(),
  };
}
