import { scriptedSource } from './scriptedSource.js';
import { createLiveSource } from './liveSource.js';

// The data interface (spec §21, issue B2). It sits between the household session and where the
// household's state comes from, so no screen knows which source is in use. Screens read only the
// session through SessionContext. App, the household switcher and the debug menu are the only parts
// that know the mode.
//
// Every source has the same members:
//
//   kind                          'scripted' or 'live'
//   open(householdId)             Promise of the saved document, or null to start from the seed
//   seed(householdId, momentId)   Promise of the document for that moment's fresh state, written
//                                 as the household's state (seeding, Reset and a jump)
//   save(householdId, document)   Queues a write. Writes are debounced, so a burst of taps is one write.
//   flush()                       Writes a queued document at once, such as when the page closes
//   status()                      'ok', 'loading' or 'unreachable'
//   onStatus(listener)            Calls listener with each new status, and returns an unsubscribe
//   reset()                       Forgets anything queued and returns the status to 'ok'
//
// Later stages add their own members beside these, such as requests, the coach and the calendar,
// so the screens never change when a stage adds one.

let live = null;

export function sourceFor(mode) {
  if (mode !== 'live') return scriptedSource;
  live ??= createLiveSource();
  return live;
}
