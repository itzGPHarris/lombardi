import { useCallback, useEffect, useState } from 'react';

// The Realtime subscriptions for live requests (spec §21, issue B4).
//
// Each starts once live mode is signed in and knows which side it is on, and stops when its effect
// cleans up: on sign out, on Return to the scripted demo, when the account or household changes, and
// when the app unmounts. Each change Realtime reports leads to a fresh read, debounced, rather than
// trusting the change's payload, so every read stays under row-level security and a delete, which
// carries only the row's key, is handled the same way. The read also runs when the channel is first
// subscribed, when the page becomes visible again and when the browser comes back online, because
// iOS Safari drops the socket while the page is in the background. supabase-js hands Realtime the
// refreshed token and rejoins the channel by itself.

export const REFRESH_DELAY_MS = 200;

// Starts watching: opens the channel, reads once it is subscribed and again after every change, and
// returns the function that stops it all. Kept apart from React so its start and stop can be tested.
export function startWatching({ open, read, onRows, onError, delay = REFRESH_DELAY_MS, doc = document, win = window,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let stopped = false;
  let timer = null;
  let first = true;
  let stop = null;
  const refresh = () => {
    if (stopped) return;
    clearTimer(timer);
    timer = setTimer(() => {
      read()
        .then((result) => {
          if (stopped) return;
          onRows(result, first);
          first = false;
        })
        .catch(() => { if (!stopped) onError(); });
    }, delay);
  };
  open(refresh)
    .then((remove) => { if (stopped) remove(); else stop = remove; })
    .catch(() => { if (!stopped) onError(); });
  const onVisible = () => { if (doc.visibilityState === 'visible') refresh(); };
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('online', refresh);
  return () => {
    stopped = true;
    clearTimer(timer);
    stop?.();
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('online', refresh);
  };
}

function useWatched({ enabled, open, read, onRows, onError }) {
  useEffect(() => {
    if (!enabled) return undefined;
    return startWatching({ open, read, onRows, onError });
  }, [enabled, open, read, onRows, onError]);
}

// Charlotte's side: the requests she sent in her household, dispatched to the session as
// LIVE_REQUESTS, whose first read raises no notification.
export function useSentRequests({ enabled, api, seedId, dispatch, onError }) {
  const open = useCallback(async (refresh) => {
    const id = await api.householdId(seedId);
    return api.watch(`requests:${id}`, `household_id=eq.${id}`, refresh, (status) => { if (status === 'SUBSCRIBED') refresh(); });
  }, [api, seedId]);
  const read = useCallback(() => api.sent(seedId), [api, seedId]);
  const onRows = useCallback(({ rows, accounts }, initial) => dispatch({ type: 'LIVE_REQUESTS', rows, accounts, initial }), [dispatch]);
  useWatched({ enabled, open, read, onRows, onError });
}

// The recipient's side: the requests sent to the signed-in adult. Null until the first read.
export function useIncomingRequests({ enabled, api, memberIds, onError }) {
  const [rows, setRows] = useState(null);
  const key = (memberIds ?? []).join(',');
  const open = useCallback(async (refresh) => (
    api.watch(`requests:to:${key}`, `recipient_id=in.(${key})`, refresh, (status) => { if (status === 'SUBSCRIBED') refresh(); })
  ), [api, key]);
  const read = useCallback(() => api.incoming(key ? key.split(',') : []), [api, key]);
  const onRows = useCallback((result) => setRows(result), []);
  useWatched({ enabled: enabled && Boolean(key), open, read, onRows, onError });
  useEffect(() => { if (!enabled) setRows(null); }, [enabled]);
  return { rows, setRows };
}
