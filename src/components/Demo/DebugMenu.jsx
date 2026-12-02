import { datelineParts, formatDateline, formatTime } from '../../demo/calendar.js';
import * as words from '../../copy/demo.js';
import styles from './Demo.module.css';

// The debug menu (spec §15, §21): the current moment and demo time, and how the demo runs, as the
// scripted demo or live mode. Live mode is never on in a presented demo (AGENTS.md rule 15), and
// the prototype always loads in the scripted demo. Its words are from fixtures section 4, "Demo
// controls".
export default function DebugMenu({ session, household, data }) {
  const parts = datelineParts(session.now, household.seed.meta.demoWeekStart);
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{words.debugMenu}</h3>
      <dl className={styles.facts}>
        <div><dt>{words.currentMoment}</dt><dd>{session.momentId}</dd></div>
        <div><dt>{words.demoTime}</dt><dd>{formatDateline(parts)}, {formatTime(session.now.time)}</dd></div>
      </dl>
      <div className={styles.row}>
        <button type="button" className={styles.choice} aria-pressed={!data.live} onClick={data.live ? data.returnToScripted : undefined}>{words.scriptedDemo}</button>
        <button type="button" className={styles.choice} aria-pressed={data.live} onClick={data.live ? undefined : data.chooseLive}>{words.liveMode}</button>
      </div>
      {data.live && data.status === 'unreachable' && (
        <>
          <p className={styles.line}>{words.unreachableLine}</p>
          <button type="button" className={styles.secondary} onClick={data.returnToScripted}>{words.returnToScripted}</button>
        </>
      )}
      {data.live && data.status !== 'unreachable' && <p className={styles.line}>{words.liveModeLine}</p>}
    </section>
  );
}
