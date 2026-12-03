import { useEffect, useMemo, useState } from 'react';
import RequestCard from './RequestCard.jsx';
import { WebPage } from './RecipientView.jsx';
import { households } from '../../demo/households.js';
import { TOKEN_PATTERN, liveCard } from '../../live/requests.js';

// The web page a link opens in live mode (spec §9 and §21, issue B4), for someone without MVP such as
// Ms. Reyes. It is the same page View as shows, the wordmark and the request with no tabs, drawn from
// what netlify/functions/request-link.js returns for the token after the # in the link. It needs no
// account and starts no household session. A token that is malformed, altered or expired gets
// nothing, so the page shows the wordmark alone: the fixtures write no words for it.
const ENDPOINT = '/.netlify/functions/request-link';
const anchor = households[0].seed.meta.demoWeekStart;
const named = (name) => name;

async function post(body) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  return response.ok ? response.json() : null;
}

export default function LinkPage({ token }) {
  const valid = TOKEN_PATTERN.test(token ?? '');
  const [request, setRequest] = useState(null);
  useEffect(() => {
    if (!valid) return undefined;
    let cancelled = false;
    post({ token }).then((found) => { if (!cancelled) setRequest(found); }).catch(() => {});
    return () => { cancelled = true; };
  }, [token, valid]);
  // The page is read at the demo time she sent it, so the card reads "Sent 1:20pm".
  const card = useMemo(() => (request ? liveCard(request, request.sent, anchor, { web: true }) : null), [request]);
  const answer = (requestId, answers, note) => {
    post({ token, answers, note: note || null }).then((found) => { if (found) setRequest(found); }).catch(() => {});
  };
  return <WebPage>{card && <RequestCard card={card} childName={named} onAnswer={answer} keepsText />}</WebPage>;
}
