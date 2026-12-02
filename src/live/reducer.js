import { momentState } from '../demo/session.js';
import { restoreSession } from './persisted.js';

// Live mode's two session actions, wrapped around the household session's reducer so the scripted
// demo's reducer stays exactly as it was (spec §21, issue B2). Every other action passes through.
//
// LOAD_SAVED replaces the session with a household loaded or seeded from the database.
// RETURN_TO_SCRIPTED leaves live mode and returns to the seed at the current moment (spec §21,
// "Turning it on").
//
// The data mode is held in the session's coachMode field, which already carries over a jump and
// already holds 'scripted' or 'live'. The name predates live mode covering more than the coach, and
// renaming it waits until tests/session.test.js may change.
export function withLiveMode(reducer) {
  return function liveModeReducer(state, action) {
    switch (action.type) {
      case 'LOAD_SAVED': return restoreSession(action.document, state);
      case 'RETURN_TO_SCRIPTED': return {
        ...momentState(state.householdId, state.momentId, { phoneFrame: state.phoneFrame, coachMode: 'scripted', visit: state.visit }),
        switcherOpen: state.switcherOpen,
      };
      default: return reducer(state, action);
    }
  };
}
