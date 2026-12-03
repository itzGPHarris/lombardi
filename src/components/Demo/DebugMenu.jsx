import { useState } from 'react';
import { datelineParts, formatDateline, formatTime } from '../../demo/calendar.js';
import * as words from '../../copy/demo.js';
import { fill } from '../../demo/today.js';
import TextInput from '../shared/TextInput.jsx';
import styles from './Demo.module.css';

// The debug menu (spec §15, §21): the current moment and demo time, and how the demo runs, as the
// scripted demo or live mode. Live mode asks for a test account's email and password until one signs
// in, then shows who is signed in and the way back to the scripted demo (issue B14). Live mode is never on in a presented demo (AGENTS.md rule 15), and
// the prototype always loads in the scripted demo. Its words are from fixtures section 4, "Demo
// controls".
// A recipient, such as Edward, has no moment or demo time of his own: his Today is drawn from the
// requests sent to him, so the two lines are hidden rather than showing his idle scripted session
// (issue B42).
export default function DebugMenu({ session, household, data }) {
  const parts = datelineParts(session.now, household.seed.meta.demoWeekStart);
  const signedOut = data.live && data.status !== 'unreachable' && !data.account;
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{words.debugMenu}</h3>
      {!data.recipient && (
        <dl className={styles.facts}>
          <div><dt>{words.currentMoment}</dt><dd>{session.momentId}</dd></div>
          <div><dt>{words.demoTime}</dt><dd>{formatDateline(parts)}, {formatTime(session.now.time)}</dd></div>
        </dl>
      )}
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
      {signedOut && (
        <>
          <p className={styles.line}>{words.liveModeLine}</p>
          {!data.checking && <SignInForm data={data} />}
        </>
      )}
      {data.live && data.status !== 'unreachable' && data.account && (
        <>
          <p className={styles.line}>{fill(words.signedInAs, { person: data.account.name })}</p>
          <button type="button" className={styles.link} onClick={data.returnToScripted}>{words.signOutAndReturn}</button>
        </>
      )}
    </section>
  );
}

// A real form, so the password manager recognises it and fills both fields. Typed text is Body
// large through TextInput (AGENTS.md rule 17).
function SignInForm({ data }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = (event) => {
    event.preventDefault();
    if (!data.signingIn) data.signIn(email, password);
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <TextInput id="live-email" label={words.email} type="email" autoComplete="username" value={email} onChange={setEmail} />
      <TextInput id="live-password" label={words.password} type="password" autoComplete="current-password" value={password} onChange={setPassword} />
      {data.signInMismatch && <p className={styles.line} role="alert">{words.signInMismatch}</p>}
      <button type="submit" className={styles.secondary} disabled={data.signingIn}>{words.signIn}</button>
    </form>
  );
}
