import { useEffect, useRef, useState } from 'react';
import Icon from '../shared/Icon.jsx';
import MomentList from './MomentList.jsx';
import ViewAs from './ViewAs.jsx';
import PhoneFrameControl from './PhoneFrame.jsx';
import DebugMenu from './DebugMenu.jsx';
import { households } from '../../demo/households.js';
import { nextStep, playsFromPresenter } from '../../demo/steps.js';
import * as words from '../../copy/demo.js';
import styles from './Demo.module.css';

// The hidden presenter control (spec §15). It opens from a long press on the parent's monogram, on
// every tab and at every size, and is never part of a screen. It switches households, jumps to a
// moment, shows a moment from the recipient's side, chooses the phone frame, resets the household
// and holds the debug menu. Play the next step plays the moment's next step when it has no tap of
// hers, such as a reply arriving, and is unavailable otherwise (spec §15, issue C80).
// In live mode a jump or Reset asks first, because it clears what is written to the household
// (spec §21). The question takes the panel's place rather than opening a sheet over it, because a
// sheet never opens another sheet.
// An adult signed in as a recipient, such as Edward, sees only his requests, so his switcher holds only
// the phone frame and the debug menu: no households, moments, Play the next step or Reset, which
// would only rewrite a household his Today never shows (issue B41).
export default function HouseholdSwitcher({ session, dispatch, household, embedded, onPhoneFrame, data }) {
  const panelRef = useRef(null);
  // The moment she asked to start again, or { reset: true } for Reset, while the question shows.
  const [asking, setAsking] = useState(null);
  const jump = (momentId) => (data.live ? setAsking({ momentId }) : dispatch({ type: 'JUMP', momentId }));
  const reset = () => (data.live ? setAsking({ reset: true }) : dispatch({ type: 'RESET' }));
  const recipient = Boolean(data.recipient);
  const confirm = () => {
    data.startAgain(asking.reset ? null : asking.momentId);
    setAsking(null);
  };
  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') dispatch({ type: 'CLOSE_SWITCHER' }); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dispatch]);
  return (
    <div className={styles.layer}>
      <div className={styles.scrim} onClick={() => dispatch({ type: 'CLOSE_SWITCHER' })} aria-hidden="true" />
      <section ref={panelRef} className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="switcher-title" tabIndex={-1}>
        <header className={styles.panelHeader}>
          <h2 id="switcher-title" className={styles.panelTitle}>{words.switcherTitle}</h2>
          <button type="button" className={styles.iconButton} aria-label={words.close} onClick={() => dispatch({ type: 'CLOSE_SWITCHER' })}>
            <Icon name="close" />
          </button>
        </header>
        {asking ? (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{words.startAgainTitle}</h3>
            <p className={styles.line}>{words.startAgainLine}</p>
            <div className={styles.row}>
              <button type="button" className={styles.secondary} onClick={confirm}>{words.startAgain}</button>
              <button type="button" className={styles.secondary} onClick={() => setAsking(null)}>{words.keepWritten}</button>
            </div>
          </section>
        ) : (
        <>
        {!recipient && (
        <>
        <ul className={styles.choices}>
          {households.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={styles.choice}
                aria-pressed={item.id === session.householdId}
                onClick={() => dispatch({ type: 'SWITCH_HOUSEHOLD', householdId: item.id })}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
        <MomentList seed={household.seed} current={session.momentId} onJump={jump} />
        {/* In live mode the recipient is another adult on another device, so View as is hidden (spec §21). */}
        {!data.live && <ViewAs household={household} current={session.viewAs} onChoose={(person) => dispatch({ type: 'VIEW_AS', person })} />}
        </>
        )}
        <PhoneFrameControl on={session.phoneFrame || embedded} onChange={onPhoneFrame} />
        {!recipient && (
        <section className={styles.section}>
          <button
            type="button"
            className={styles.secondary}
            disabled={!(playsFromPresenter(nextStep(session.momentId, session.played)) || data.playsNext)}
            onClick={() => dispatch({ type: 'NEXT_STEP' })}
          >
            {words.playNextStep}
          </button>
          <button type="button" className={styles.secondary} onClick={reset}>{words.reset}</button>
        </section>
        )}
        <DebugMenu session={session} household={household} data={data} />
        </>
        )}
      </section>
    </div>
  );
}
