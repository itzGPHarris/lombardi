import { useMemo } from 'react';
import ConversationShell from '../Layout/ConversationShell.jsx';
import Notice from '../shared/Notice.jsx';
import CaptureBar from './CaptureBar.jsx';
import Conversation from './Conversation.jsx';
import { useNavigation } from '../Layout/navigation.js';
import useActions from '../../hooks/useActions.js';
import { useSession } from '../../demo/SessionContext.js';
import { coachView } from '../../demo/tabs.js';
import { articles } from '../../demo/articles.js';
import { tabs } from '../../copy/navigation.js';
import { useLiveCoach } from '../../live/CoachContext.js';
import { coachTakingLonger, tryAgain } from '../../copy/coach.js';
import { coachLimit } from '../../copy/demo.js';
import { captureBar } from '../../copy/today.js';
import styles from './Coach.module.css';

// The Coach tab (spec §6): a conversation with the fixed title bar, the monogram and the tab bar,
// the capture bar at its foot, and the conversation as it stands at the moment, read from the seed.
// It opens at the newest message, as a conversation does. Choosing an option and talking to the coach
// play the moment's steps (src/demo/steps.js); an attached article opens its page.
export default function CoachTab() {
  const { session, dispatch, household } = useSession();
  const step = (trigger) => dispatch({ type: 'STEP', trigger });
  const { openPage } = useNavigation();
  const run = useActions();
  const view = useMemo(
    () => coachView({ seed: household.seed, articles, momentId: session.momentId, played: session.played }),
    [household.seed, session.momentId, session.played],
  );
  const title = tabs.find((tab) => tab.id === 'coach').label;
  // In live mode what she types or photographs, and her questions, go to the live coach (spec §21,
  // issue B5). While it reads, her words show with the thinking dots under them.
  const coach = useLiveCoach();
  const live = session.coachLive ?? {};
  const pending = coach && live.pending?.surface === 'coach' ? live.pending : null;
  const failed = coach && live.failed?.surface === 'coach' ? live.failed : null;
  const liveBar = coach ? {
    onGive: (text) => coach.give({ surface: 'coach', text }),
    onCamera: () => coach.pickPhoto('coach'),
    onAttach: () => coach.pickPhoto('coach'),
    photo: live.photos?.coach ? { alt: captureBar.camera } : null,
  } : {};
  const field = (
    <div className={styles.capture}>
      {coach && live.notice && <Notice text={coachLimit} onDismiss={coach.dismissNotice} />}
      <CaptureBar onVoice={() => step('voice:coach')} {...liveBar} />
    </div>
  );
  return (
    <ConversationShell title={title} isTab opensAtEnd newest={`${session.played}:${session.coach?.messages?.length ?? 0}:${pending ? 1 : 0}`} field={field}>
      <Conversation
        waiting={pending && { text: pending.capture.text, preview: pending.preview }}
        failed={failed && { text: coachTakingLonger, retry: tryAgain, onRetry: coach.retry }}
        days={view.days}
        onAction={(action) => run(action.action)}
        onChoose={(messageId, optionId) => step(`option:${messageId}:${optionId}`)}
        onAddToItem={(itemId) => step(`add-to-item:${itemId}`)}
        onOpenArticle={(id) => openPage('article', id)}
      />
    </ConversationShell>
  );
}
