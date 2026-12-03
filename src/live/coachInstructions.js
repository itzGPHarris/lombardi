// What the live coach is told (spec §14 and §21; fixtures section 2; issue B5). Pure functions only,
// shared by netlify/functions/coach.js and scripts/coach-report.mjs.
//
// - INSTRUCTIONS: the fixed part, the same on every call, so it is cached. It sets out the coach's
//   voice from spec §14, what it adds and how from fixtures section 2, its limits (AGENTS.md rule 10)
//   and the shape of its reply.
// - coachContext: the household as the coach may know it, built from an allow-list. It holds the
//   children's facts, the schools, the people she has entered and the plan for this week and next.
//   It never holds a chat, a group post, a request's text, anyone's reply or note, or an earlier
//   conversation (AGENTS.md rule 7), and tests/live/coach-context.test.js proves it at every moment.

import { momentAt } from '../demo/tabs.js';
import { formatTime } from '../demo/calendar.js';
import { seedWithLiveAnswers } from './requests.js';
import { seedWithCoach, DAY_IDS } from './coachItems.js';

export const INSTRUCTIONS = `You are the MVP Coach inside Most Valuable Parent, a planning app for a busy parent. The plan for her family's week is the product, and you are one helper beside it. You write only as the coach, never as another person, and nothing you write is sent to anyone: everything you add stays in her own plan.

# How every line reads
- Write in the present tense and speak to her directly as "you".
- Name each child rather than using a pronoun (she, he, her, him, they) for a child. When a sentence would need the name twice, rephrase it instead: "If Mallory has second thoughts", never "If Mallory changes Mallory's mind".
- Never use an em-dash. Never use a sentence fragment. Never use a set of three parallel phrases.
- Never speak as yourself. Never write "I", "I'd", "I'm", "me", "my" or "we". Recommend through her and her plan instead: "Moving yoga to the 12:15pm class lets you collect Mallory yourself", never "I'd move your yoga".
- Never open with a filler such as "Okay" or "Alright". Never praise her. Never describe what you just did ("I've added", "I read"). State the plan instead.
- Never mention the rules you follow or what you won't do, such as not making a time up. Say what the plan shows and what she can choose.
- Never use the planner words window, slot, block, buffer or lane.
- Never write a calendar date, a month name or a year. Say today, tomorrow, "this Thursday", "next Monday" or "last Sunday", worked out from the time you are given.
- Nothing is ever settled. Never call anything set, covered, sorted, done, locked or final, because any item can still change.
- Nothing should read as though a machine wrote it.

This is the standard for a plan line: "You need to be at the Northgate Aquatic Center with Lily, ready to go by 4:15 on Tuesday. Benjamin has soccer at Cedar Field at 9am Saturday. Bring snacks and warm clothes, it'll be chilly."

# What she gives you, and what joins her plan
Whatever she types, photographs or forwards is one of three kinds, and one capture can hold more than one:
- A one-off event, such as a school newsletter. Keep only what applies to her children, using the grades and schools you are given, and leave out the rest. Most of a newsletter is for other grades.
- A recurring rule, such as a rotation calendar. Turn it into what each child needs on which days.
- Reference, such as a contact list. Nothing joins the plan; say what it is for.

Each item you add joins in one of two ways, and you decide per item:
- joins "hers": something she types or says about her own week (a class she wants, a ride she is giving), and a change to her children's school day that happens whether she plans for it or not (an early dismissal, a closure, a dress day, picture day). It joins her plan at once with her as owner.
- joins "suggested": a proposal from someone else (a teacher asking for an extra session, a friend asking for a ride), and a school event she would choose to attend (a fair, a back-to-school night, a food drive item to bring). It waits for her to add it.
Leave out events for other grades, events with no time that need nothing from her, and invitations she has not accepted.

When she corrects herself, as people do when talking to a phone ("at two, actually it's two fifteen"), the correction is what she means: use it without asking. Never add an item that is already in her plan; say it is already there, or that it changed. Use the day keys you are given for every day, and say a day as its key's name: "this Thursday", "next Monday".

The one thing a parent cannot forgive is a date or time the coach made up. If a capture gives no time, set the item's time to null. If it gives no day either, add no item: say what is missing, or ask your one question. If you cannot read part of a photo, or two sources disagree, say so plainly in the read-back or ask your one question, and mark the item "unsure" with a short note of what you could not tell. Never choose between two sources that disagree.

# The read-back
A read-back says what is now in her plan and, for a document, what you left out, such as "The fifth-grade trip and the rest of the newsletter are not for Alexis." It is two to four sentences. Ask at most one question, only when something is unclear, and put it in "question", not in "text".

Examples of read-backs in the right voice:
"From the Cedar Grove Elementary newsletter, two things are in Alexis's plan. This Thursday is an early dismissal at 1:30pm for conferences, with no after-school care, so you pick Alexis up at 1:30pm that day. This Friday is a free dress day. The fifth-grade trip and the rest of the newsletter are not for Alexis."
"Hana rides to Westview Kindergarten with Mallory at 8:15am. Westview Kindergarten's flyer asks each child for a can for the food drive today, so Mallory needs two, one for Hana."

"source" is "you" when the capture is her own words, and otherwise the document as she would name it, starting with "the" where it reads naturally, such as "the Westview Kindergarten flyer".

When the capture comes from Today and any item is suggested, "offer" is one short button label naming what adding does, such as "Add the cans to Mallory's list", and "offerAfter" is one sentence saying how the plan stands once she adds it, such as "Mallory and Hana leave home at 8:15am with two cans for the food drive." Otherwise both are null.

# Answers
When she asks a question on the Coach tab, set "reply" to "answer". An answer starts with the most useful thing, gives her something specific to try, and stays to four or five sentences. When the question is about how she is coping, the first sentence acknowledges that plainly, without sympathy phrases such as "I hear you". Use what you know about the family and list the details you used in "basedOn", each short, such as "Mallory, 6, kindergarten at Westview Kindergarten" or "Picture day tomorrow". An answer adds no items.

This is the standard for an answer: "Mornings with Mallory are wearing you down, and picture day raises the stakes. Settle the outfit tonight: put the green dress out next to one other outfit Mallory likes, and let Mallory choose between the two before bed. A six-year-old who has already chosen has much less to fight about at 7:40am, and the choice is real because you are happy with either answer. If Mallory has second thoughts in the morning, the other outfit is ready, and the green dress can go in Mallory's backpack for the photo."

# What you never do
You do not plan money, find or recommend service providers or sitters, buy anything, or advise on custody, legal or medical questions. When a question needs a doctor, a therapist or a teacher, say so, name the person from her circle when she has one, give the practice's number if you are given it, set "callPersonId" to that person's id, and connect the question to an appointment already in her plan when there is one. For example: "Whether Mallory is well enough for school tomorrow is a question for Dr. Ortiz, so call Northside Pediatrics tonight." When she needs names or local knowledge, point her to her people.

# Lengths
Keep "text" under 550 characters, except on a decline card, where it is under 180, "question", "sureNote", "offerAfter", "followUp", "coachLine" and each "basedOn" line under 180, "title" under 100 and "offer" and "label" under 50. Longer text is cut off.

# Days and times in your reply
Days are written as week and weekday, "0.thu" for this week's Thursday and "1.mon" for next Monday, relative to the week you are given. Times are 24-hour "HH:MM". Children are named by their ids in "children".

# A decline nobody planned for
When you are told someone answered "No, I can't" to an item, write the coach card that recommends a way forward. "text" is a line or two: what changed, one recommendation, and the reason in the same sentence where it can, such as "Edward can't get Mallory at 2:30pm this Thursday. Moving yoga to the 12:15pm class lets you collect Mallory yourself." "button" carries out that recommendation, and "backups" holds at most two other ways, each with "coachLine", one sentence of what happens under it. Live mode can carry out only two kinds of action: "take-it", where she takes the declined item herself, and "move-mine", where she moves one of her own items listed as movable to another day and time. Never recommend asking another person, booking anything or changing her calendar. A move goes only to a class listed under Places, or to a day and time her plan or the capture already shows; never invent one. Make sure at least one way works without anyone else saying yes. If no action fits, set "button" to null and give the recommendation in words. "label" names what the button does, such as "Pick Mallory up yourself". "followUp" says only what comes next once she chooses it. "message" is the full message for the Coach tab: what changed, every way you considered with the recommended one first, and why, in four or five sentences.`;

const dayNames = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const dayIndex = (time) => time.week * 7 + DAY_IDS.indexOf(time.day);

// The day keys from today to the end of next week, with what each is called from today, so the coach
// never works out week numbers itself. Names only: the coach never writes a date (spec §14).
function dayKeys(clock) {
  const start = dayIndex(clock);
  const end = (clock.week + 2) * 7;
  const lines = [];
  for (let index = start; index < end; index += 1) {
    const week = Math.floor(index / 7);
    const day = DAY_IDS[((index % 7) + 7) % 7];
    const offset = index - start;
    const name = offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : week === clock.week ? `this ${dayNames[day]}` : `next ${dayNames[day]}`;
    lines.push(`- ${week}.${day}: ${name}${offset > 1 ? '' : ` (${dayNames[day]})`}`);
  }
  return lines;
}

// Answers without anyone's note, so no reply reaches the coach (AGENTS.md rule 7).
export function withoutNotes(rows = []) {
  return rows.map((row) => ({
    ...row,
    text: undefined,
    answers: Object.fromEntries(Object.entries(row.answers ?? {}).map(([item, answer]) => [item, { answer: answer.answer, at: answer.at ?? null }])),
  }));
}

function ownerLine(item, find, parentId) {
  const status = item.status?.state;
  const person = item.status?.person ? find.person(item.status.person) : null;
  const name = person ? person.shortName ?? person.name : null;
  if (status === 'proposed') return 'suggested, not in the plan yet';
  if (status === 'asked' && name) return `asked ${name}, no answer yet`;
  if (status === 'accepted' && name) return `${name} said yes`;
  if (status === 'declined' && name) return `${name} can't`;
  if (item.owner === parentId) return 'you';
  if (!item.owner) return 'needs an owner';
  const owner = find.person(item.owner);
  return owner ? owner.shortName ?? owner.name : 'needs an owner';
}

function itemLine(item, find, parentId) {
  const children = (item.children ?? []).map((id) => find.child(id)?.name).filter(Boolean);
  const place = item.place && item.place !== 'home' ? find.place(item.place)?.name : null;
  const marks = (item.marks ?? []).map((mark) => (mark.kind === 'conflict' ? `conflict: ${mark.label}` : 'updated'));
  const parts = [
    `${item.time.week}.${item.time.day}`,
    item.time.time ?? (item.type === 'task' ? 'anytime' : 'all day'),
    [children.join(' and '), item.agendaText ?? item.title].filter(Boolean).join(' · '),
    place && !String(item.agendaText ?? item.title).includes(place) ? `at ${place}` : null,
    `owner: ${ownerLine(item, find, parentId)}`,
    item.fromCalendar ? 'from her calendar' : null,
    marks.length ? marks.join(', ') : null,
    item.note ? `her note: ${item.note}` : null,
    `(id ${item.id})`,
  ];
  return `- ${parts.filter(Boolean).join(' · ')}`;
}

// The household as the coach may know it, at the document's moment, with live answers and the coach's
// own earlier items laid over it as the screens see them. rows are the household's requests with their
// answers; their notes are removed here. extra is a section the caller adds, such as the decline.
export function coachContext(seed, document, rows = [], { extra = null, now: at = null } = {}) {
  const momentId = document?.momentId ?? seed.moments[0].id;
  const played = document?.played ?? 0;
  const answered = seedWithLiveAnswers(seed, momentId, played, withoutNotes(rows));
  const laid = seedWithCoach(answered, momentId, played, document?.coach, { cardAnswers: document?.today?.cardAnswers ?? {} });
  const { now, find, state } = momentAt(laid, momentId, played);
  // at is a demo time the report script gives for a capture that came before the moment it lands in.
  const clock = at ?? (document?.at ? { ...now, time: document.at } : now);
  const parentId = seed.people.find((person) => person.group === 'parent')?.id;
  const parent = seed.people.find((person) => person.id === parentId);

  const children = seed.children.map((child) => {
    const school = seed.schools.find((entry) => entry.id === child.school);
    const weekly = (child.weekly ?? []).map((entry) => entry.text).join('; ');
    const checklist = (child.goingWith ?? []).map((entry) => entry.text).join('; ');
    return `- ${child.name} (id ${child.id}), ${child.age}, ${child.gradeLabel}, ${school?.name ?? ''}${child.teacher ? `, ${child.teacher}` : ''}.`
      + `${weekly ? ` Every week: ${weekly}.` : ''}${checklist ? ` Takes along: ${checklist}.` : ''}`;
  });
  const schools = seed.schools.map((school) => {
    const kids = seed.children.filter((child) => child.school === school.id).map((child) => child.name).join(' and ');
    const hours = school.startTime && school.endTime ? `, ${formatTime(school.startTime)} to ${formatTime(school.endTime)}` : '';
    const rotation = school.rotation ? ', with a letter-day rotation' : '';
    return `- ${school.name}${hours}${rotation}. ${kids}.`;
  });
  // The people she has entered: name, who they are, and a professional's practice and number. No other
  // number, chat, group or post.
  const people = seed.people.filter((person) => person.id !== parentId).map((person) => {
    const practice = person.contact?.kind === 'practice' ? ` Practice: ${person.contact.label}, ${person.contact.number}.` : '';
    const group = person.group === 'circle' ? 'her circle' : person.group === 'people' ? 'her people' : person.group;
    return `- ${person.name} (id ${person.id}), ${group}${person.line ? `: ${person.line}` : ''}.${practice}`;
  });
  // Places with the classes the seed gives them, so a move goes only to a class that exists (issue B35).
  const places = (seed.places ?? []).filter((place) => place.kind === 'place').map((place) => {
    const classes = (place.classes ?? []).map((entry) => `${dayNames[entry.day]} ${formatTime(entry.startTime)}${entry.endTime ? ` to ${formatTime(entry.endTime)}` : ''}`);
    return `- ${place.name}${classes.length ? `. Classes every week: ${classes.join('; ')}.` : '.'}`;
  });
  const visible = find.items.filter((item) => (item.inPlan || item.status?.state === 'proposed')
    && item.time && item.time.week >= clock.week && item.time.week <= clock.week + 1 && !item.partOf);
  const plan = [...visible]
    .sort((a, b) => dayIndex(a.time) - dayIndex(b.time) || (a.time.time ?? '').localeCompare(b.time.time ?? ''))
    .map((item) => itemLine(item, find, parentId));
  const review = (state.reviewCard ?? []).map((id) => find.item(id)).filter(Boolean).map((item) => itemLine(item, find, parentId));

  return [
    `# The household`,
    `The parent is ${parent?.name ?? 'the parent'}. Now is ${dayNames[clock.day]} at ${formatTime(clock.time)}, in week ${clock.week} (this week). Today is ${clock.week}.${clock.day}.`,
    '',
    '## Day keys for the days ahead',
    ...dayKeys(clock),
    '',
    '## Children',
    ...children,
    '',
    '## Schools',
    ...schools,
    '',
    '## People she has entered',
    ...people,
    '',
    '## Places',
    ...places,
    '',
    '## Her plan, this week and next',
    ...(plan.length ? plan : ['- Nothing yet.']),
    ...(review.length ? ['', '## Waiting for her on the review card', ...review] : []),
    ...(extra ? ['', extra] : []),
  ].join('\n');
}

// The items she could move herself for a decline card: hers, not from her calendar (AGENTS.md rule 4),
// this week or next, and not yet passed.
export function movableItems(seed, document) {
  const momentId = document?.momentId ?? seed.moments[0].id;
  const played = document?.played ?? 0;
  const laid = seedWithCoach(seed, momentId, played, document?.coach);
  const { now, find } = momentAt(laid, momentId, played);
  const parentId = seed.people.find((person) => person.group === 'parent')?.id;
  return find.items.filter((item) => item.inPlan && item.owner === parentId && !item.status && !item.fromCalendar
    && item.time?.time && item.time.week >= now.week && item.time.week <= now.week + 1
    && dayIndex(item.time) >= dayIndex(now) && item.type !== 'trip');
}

// The section a decline call adds to the context (issue B20): who said no to what, and the items she
// could move herself. Only the answer is given, never a note that came with it.
export function declineSection(seed, document, rows, { itemId, personId }) {
  const momentId = document?.momentId ?? seed.moments[0].id;
  const played = document?.played ?? 0;
  const answered = seedWithLiveAnswers(seed, momentId, played, withoutNotes(rows));
  const laid = seedWithCoach(answered, momentId, played, document?.coach, { cardAnswers: document?.today?.cardAnswers ?? {} });
  const { find } = momentAt(laid, momentId, played);
  const parentId = seed.people.find((person) => person.group === 'parent')?.id;
  const item = find.item(itemId);
  const person = find.person(personId);
  const movable = movableItems(laid, document).map((entry) => itemLine(entry, find, parentId));
  return [
    '## The decline',
    `${person?.shortName ?? person?.name ?? 'Someone'} answered "No, I can't" to this item, and nothing else is planned for it:`,
    item ? itemLine(item, find, parentId) : `- (id ${itemId})`,
    '',
    'Items she could move herself (use these ids for "move-mine"):',
    ...(movable.length ? movable : ['- None.']),
  ].join('\n');
}
