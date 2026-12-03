import { browserClient } from './supabase.js';

// The browser's side of the live coach (spec §21, issue B5). It writes anything queued in the plan
// first, so the function reads the household as she sees it, then calls netlify/functions/coach.js
// with the signed-in adult's token. It knows nothing of the model.
//
// It resolves to one of:
//   { status: 'ok', reply }    the read-back, answer or decline card
//   { status: 'limited' }      the day's cost limit is reached: the limit line, then the scripted demo
//   { status: 'failed' }       anything else, shown with the capture failure words
// A slow or failed call keeps the thinking dots for up to 20 seconds from the tap (spec §21, "When a
// service fails"), so a failure is held until then, and a call still waiting then is given up.

export const COACH_ENDPOINT = '/.netlify/functions/coach';
export const WAIT_MS = 20_000;

async function accessToken(client = browserClient) {
  const supabase = typeof client === 'function' ? client() : client;
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token ?? null;
}

export async function askCoach(body, {
  source = null,
  token = accessToken,
  fetcher = (...args) => fetch(...args),
  waitMs = WAIT_MS,
  // Elapsed time only, for the 20 seconds; never a date (AGENTS.md rule 2).
  now = () => performance.now(),
  sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
} = {}) {
  const started = now();
  const held = async (result) => {
    const left = waitMs - (now() - started);
    if (left > 0) await sleep(left);
    return result;
  };
  try {
    await source?.flush?.();
    const bearer = await token();
    if (!bearer) return held({ status: 'failed' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(0, waitMs - (now() - started)));
    let response;
    try {
      response = await fetcher(COACH_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 429) return { status: 'limited' };
    if (!response.ok) return held({ status: 'failed' });
    const reply = await response.json();
    // Development only: the cost and voice check of each call, for the stage's evidence. Never a line.
    if (import.meta.env?.DEV && reply?.call) console.info('[live coach]', JSON.stringify({ cost: reply.call.costUsd, ms: reply.call.ms, voice: reply.voice }));
    return { status: 'ok', reply };
  } catch {
    return held({ status: 'failed' });
  }
}

// A photo from her device as the model takes it: a JPEG no longer than 1568 pixels on its long side,
// base64 without its data: prefix. The preview is shown only while the page is open, because the
// plan document keeps no image (docs/issues.csv).
export const MAX_EDGE = 1568;
export function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const preview = canvas.toDataURL('image/jpeg', 0.82);
      resolve({ preview, image: { mediaType: 'image/jpeg', data: preview.slice(preview.indexOf(',') + 1) } });
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    image.src = url;
  });
}
