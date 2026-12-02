import { householdById } from '../demo/households.js';
import { databaseTransport } from './database.js';
import { freshDocument, stableJson } from './document.js';

// The live source (spec §21, issues B2 and B3): the signed-in adult's household is read from and
// written to Supabase through the database transport in src/live/database.js, under row-level
// security. The browser holds only the publishable key and the adult's token.

export const SAVE_DELAY_MS = 800;
export const REQUEST_TIMEOUT_MS = 8000;

export function createLiveSource({
  transport = databaseTransport,
  delay = SAVE_DELAY_MS,
  timeout = REQUEST_TIMEOUT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let status = 'ok';
  const listeners = new Set();
  let lastWritten = null;
  let pending = null;
  let timer = null;
  // The moment the household was last seeded at, which a household with no plan yet starts from.
  let startMoment = null;

  const setStatus = (next) => {
    if (next === status) return;
    status = next;
    for (const listener of listeners) listener(status);
  };

  // Any request that fails or takes longer than the timeout means the database can't be reached.
  const request = (call) => {
    let timeoutId;
    const slow = new Promise((_, reject) => { timeoutId = setTimer(() => reject(new Error('timeout')), timeout); });
    return Promise.race([transport(call), slow])
      .then((response) => {
        if (response.status >= 500 || (response.status >= 400 && response.status !== 404)) throw new Error(`status ${response.status}`);
        return response;
      })
      .catch((error) => { setStatus('unreachable'); throw error; })
      .finally(() => clearTimer(timeoutId));
  };

  const cancelTimer = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const write = ({ keepalive = false } = {}) => {
    cancelTimer();
    if (!pending) return Promise.resolve();
    const { householdId, document, json } = pending;
    pending = null;
    return request({ method: 'PUT', householdId, body: { document }, keepalive })
      .then(() => { lastWritten = json; setStatus('ok'); })
      .catch(() => {});
  };

  return {
    kind: 'live',
    async open(householdId) {
      setStatus('loading');
      const response = await request({ method: 'GET', householdId });
      setStatus('ok');
      startMoment = response.json?.seededMoment ?? null;
      if (response.status === 404) return null;
      lastWritten = stableJson(response.json.document);
      return response.json.document;
    },
    async seed(householdId, momentId) {
      cancelTimer();
      pending = null;
      // The fresh state is known before the answer comes back, so the session's first save after a
      // jump finds it already written and doesn't write it again.
      lastWritten = stableJson(freshDocument(householdById(householdId).seed, momentId));
      const response = await request({ method: 'POST', householdId, body: { action: 'seed', momentId } });
      setStatus('ok');
      lastWritten = stableJson(response.json.document);
      return response.json.document;
    },
    save(householdId, document) {
      const json = stableJson(document);
      if (json === lastWritten && !pending) return;
      if (json === lastWritten) { cancelTimer(); pending = null; return; }
      if (pending?.json === json) return;
      pending = { householdId, document, json };
      cancelTimer();
      timer = setTimer(() => { write(); }, delay);
    },
    flush: () => write({ keepalive: true }),
    status: () => status,
    // Where the household starts when it has no plan yet: C-01 for Charlotte's, C-04 for Edward's.
    startMoment: () => startMoment,
    onStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() {
      cancelTimer();
      pending = null;
      lastWritten = null;
      startMoment = null;
      setStatus('ok');
    },
    // For tests: whether a write is waiting.
    hasPending: () => pending !== null,
  };
}
