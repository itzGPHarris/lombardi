import { useMemo, useState } from 'react';
import ComposerShell from '../Layout/ComposerShell.jsx';
import Button from '../shared/Button.jsx';
import { useNavigation } from '../Layout/navigation.js';
import { useSession } from '../../demo/SessionContext.js';
import { draftView } from '../../demo/requests.js';
import { useOutbox } from '../../live/OutboxContext.js';
import styles from './Requests.module.css';

// The draft (spec §9, "The draft screen"): a composer with Back, the address line, the text the coach
// drafted in her voice for her to change, and Send at the foot. It previews none of the recipient's
// buttons (spec 0.54, S14).
// Nothing goes until she taps Send or "Send from" the app it is handed to (AGENTS.md rule 3). Sending
// plays the moment's step for it and returns her where she was; Back changes nothing. A request has
// no Undo once it has gone (spec §5). A handoff is staged: it returns her at once, and its task is on
// her list (spec §9, "Every handoff leaves a task").
// The text she sends goes to the outbox first. In live mode that writes the request as she sent it,
// and a request that goes by text message hands her to her own Messages app with the text and the
// link filled in (spec §21, issue B4). In the scripted demo the outbox does nothing. In live mode Send
// is unavailable where it would write nothing (issue B40).
export default function RequestDraft({ requestId }) {
  const { session, dispatch, household } = useSession();
  const { back } = useNavigation();
  const outbox = useOutbox();
  const seed = household.seed;
  const view = useMemo(
    () => draftView({ seed, momentId: session.momentId, played: session.played, requestId }),
    [seed, session.momentId, session.played, requestId],
  );
  const [text, setText] = useState(view?.text ?? '');
  if (!view) return <ComposerShell heading="" onBack={back} />;
  const send = () => {
    const handoff = outbox.send({ requestId: view.id, text });
    dispatch({ type: 'STEP', trigger: `send:${view.id}` });
    back();
    // Sent from Ask for help, she returns to the item's page, which now shows the person asked.
    if (session.stack.at(-2)?.kind === 'ask-for-help') back();
    if (handoff) window.location.href = handoff;
  };
  return (
    <ComposerShell heading="" onBack={back} primary={<Button kind="primary" full disabled={!text.trim() || !outbox.canSend(view.id)} onClick={send}>{view.send}</Button>}>
      <div className={styles.draft}>
        <p className={styles.to}>{view.to}</p>
        <textarea className={styles.textBox} rows={2} value={text} aria-label={view.to} onChange={(event) => setText(event.target.value)} />
      </div>
    </ComposerShell>
  );
}
