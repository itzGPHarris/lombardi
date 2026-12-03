import { useState } from 'react';
import Button from '../shared/Button.jsx';
import RequestItem from './RequestItem.jsx';
import styles from './Requests.module.css';

// The request as its recipient sees it (spec §9, "The recipient's view"; frames 2853:13508,
// 2853:13527, 2853:13541, 2853:13559, 2853:15922 and Ms. Reyes's web page): the sentence saying what
// Charlotte is asking, when she sent it, her text, each item with "Yes, I can" and "No, I can't", and
// the note field. Once every item is answered, the answers with Change, "Your note:" and the line
// saying Charlotte can see them.
//
// The answers are scripted (spec §15): the taps that give the moment's scripted answer play its step,
// so her plan changes as the fixtures write it, and a tap the moment doesn't script changes nothing.
// In C-02 the first "Yes, I can" holds on the card and the second plays the step. Focusing the note
// field fills in the note the fixtures write, as in C-04b.
//
// In live mode (card.live, issue B4) every answer is real. Each item takes "Yes, I can" or "No, I
// can't", and once every item has one the answers go with the note in the field, as
// onAnswer(requestId, [{ item, answer }], note). Change reopens that item with the note field and Send
// answer, which sends the changed answer the same way (spec §9, "Answers can be changed").
export default function RequestCard({ card, childName, onAnswer, keepsText = false }) {
  const [taps, setTaps] = useState({});
  const [note, setNote] = useState('');
  // Edward changing his answer in C-06: the item reopens with his note until he sends it.
  const [changeSent, setChangeSent] = useState(false);
  // Live mode: the item being changed, and the answer chosen for it before Send answer.
  const [liveChanging, setLiveChanging] = useState(null);
  const changing = card.live
    ? liveChanging && { item: liveChanging, note: null }
    : card.changing && !changeSent ? card.changing : null;
  const word = (choice) => (choice === 'yes' ? card.words.yes : card.words.no);

  const choose = (itemId, choice) => {
    if (card.live) {
      const next = { ...taps, [itemId]: choice };
      setTaps(next);
      if (changing) return;
      const open = card.rows.filter((row) => !row.answer);
      if (open.every((row) => next[row.id])) onAnswer(card.id, open.map((row) => ({ item: row.id, answer: next[row.id] })), note);
      return;
    }
    if (choice !== 'yes' || !card.scripted?.items.includes(itemId)) return;
    const next = { ...taps, [itemId]: card.words.yes };
    if (card.scripted.items.every((id) => next[id])) onAnswer(card.id);
    else setTaps(next);
  };
  const change = (itemId) => {
    if (!card.live) return;
    setTaps((current) => ({ ...current, [itemId]: undefined }));
    setLiveChanging(itemId);
  };
  const sendChange = () => {
    if (!card.live) { setChangeSent(true); return; }
    if (!taps[liveChanging]) return;
    onAnswer(card.id, [{ item: liveChanging, answer: taps[liveChanging] }], note);
    setLiveChanging(null);
  };
  const answerFor = (row) => {
    if (changing && changing.item === row.id) return card.live && taps[row.id] ? word(taps[row.id]) : null;
    if (card.live) return taps[row.id] ? word(taps[row.id]) : row.answer;
    return row.answer ?? taps[row.id] ?? null;
  };
  const answered = !changing && card.rows.every((row) => answerFor(row));
  // In MVP the answered card folds Charlotte's text away (2853:13527, 2853:15922). The web page a text
  // message opens keeps it after the answer, as 2853:13611 draws it.
  const showText = keepsText || (!card.answered && !answered && !changing);
  const fillNote = () => { if (!note && card.scripted?.note) setNote(card.scripted.note); };

  return (
    <article className={styles.card}>
      <header className={styles.cardHead}>
        <h2 className={styles.heading}>{card.heading}</h2>
        {card.sent && <p className={styles.sent}>{card.sent}</p>}
      </header>
      {showText && <p className={styles.text}>{card.text}</p>}
      {card.rows.map((row) => (
        <div key={row.id} className={styles.rule}>
          <RequestItem
            row={row}
            childName={childName}
            answer={answerFor(row)}
            words={card.words}
            onYes={() => choose(row.id, 'yes')}
            onNo={() => choose(row.id, 'no')}
            onChange={() => change(row.id)}
          />
        </div>
      ))}
      {!answered && (
        <>
          {card.words.noMvpNeeded && <p className={styles.noMvp}>{card.words.noMvpNeeded}</p>}
          <label className={styles.note}>
            <span className={styles.noteLabel}>{card.words.addNote}</span>
            <textarea
              className={styles.noteBox}
              rows={changing ? 2 : 1}
              value={changing && !card.live ? changing.note ?? '' : note}
              readOnly={!!changing && !card.live}
              onFocus={fillNote}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {changing && <Button kind="primary" full onClick={sendChange}>{card.words.sendAnswer}</Button>}
        </>
      )}
      {answered && card.yourNote && <p className={styles.meta}>{card.yourNote}</p>}
      {answered && <p className={styles.meta}>{card.words.after}</p>}
    </article>
  );
}
