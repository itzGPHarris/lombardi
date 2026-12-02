import { householdById } from '../demo/households.js';
import { freshDocument } from './document.js';

// The scripted source: the household's state comes from the seed, as it always has, and nothing is
// ever saved, so a reload starts again on C-00 (spec §15, §16 standing decision 5).
const noop = () => {};

export const scriptedSource = {
  kind: 'scripted',
  open: async () => null,
  seed: async (householdId, momentId) => freshDocument(householdById(householdId).seed, momentId),
  save: noop,
  flush: noop,
  status: () => 'ok',
  onStatus: () => noop,
  reset: noop,
};
