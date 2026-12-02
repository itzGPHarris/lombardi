import { householdById } from '../demo/households.js';
import { freshDocument, stableJson } from './document.js';

// The live source (spec §21, issue B2): the household's state is read from and written to the
// database through one Netlify function, which holds the secret key. The browser never talks to
// Supabase directly in this stage, and never holds a secret key.

export const FUNCTION_PATH = '/.netlify/functions/household';
export const SAVE_DELAY_MS = 800;
export const REQUEST_TIMEOUT_MS = 8000;

// The transport the app uses. Tests pass a fake in its place, so nothing reaches the network.
export async function fetchTransport({ method, householdId, body, keepalive = false }) {
  const response = await fetch(`${FUNCTION_PATH}?household=${encodeURIComponent(householdId)}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    keepalive,
  });
  const json = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, json };
}

export function createLiveSource({
  transport = fetchTransport,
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
    onStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() {
      cancelTimer();
      pending = null;
      lastWritten = null;
      setStatus('ok');
    },
    // For tests: whether a write is waiting.
    hasPending: () => pending !== null,
  };
}
