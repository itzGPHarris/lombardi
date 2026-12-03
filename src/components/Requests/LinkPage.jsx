import { useEffect, useMemo, useState } from 'react';
import RequestCard from './RequestCard.jsx';
import { WebPage } from './RecipientView.jsx';
import { households } from '../../demo/households.js';
import { TOKEN_PATTERN, liveCard } from '../../live/requests.js';
import { linkExpired } from '../../copy/requests.js';
import styles from './Requests.module.css';

// The web page a link opens in live mode (spec §9 and §21, issue B4), for someone without MVP such as
// Ms. Reyes. It is the same page View as shows, the wordmark and the request with no tabs, drawn from
// what netlify/functions/request-link.js returns for the token after the # in the link. It needs no
// account and starts no household session. A token that is malformed, altered or expired gets
// nothing, so the page names no one and shows only the fixtures' line under the wordmark (issue B19).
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
  if (response.ok) return response.json();
  // The function answers 404 for a token that is altered, expired or no longer holds a request.
  return response.status === 404 ? { missing: true } : null;
}

export default function LinkPage({ token }) {
  const valid = TOKEN_PATTERN.test(token ?? '');
  const [request, setRequest] = useState(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!valid) return undefined;
    let cancelled = false;
    post({ token }).then((found) => {
      if (cancelled) return;
      if (found?.missing) setMissing(true);
      else setRequest(found);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [token, valid]);
  // The page is read at the demo time she sent it, so the card reads "Sent 1:20pm".
  const card = useMemo(() => (request ? liveCard(request, request.sent, anchor, { web: true }) : null), [request]);
  const answer = (requestId, answers, note) => {
    post({ token, answers, note: note || null }).then((found) => {
      if (found?.missing) setMissing(true);
      else if (found) setRequest(found);
    }).catch(() => {});
  };
  const expired = !valid || missing;
  return (
    <WebPage>
      {expired && <p className={styles.expired}>{linkExpired}</p>}
      {!expired && card && <RequestCard card={card} childName={named} onAnswer={answer} keepsText />}
    </WebPage>
  );
}
