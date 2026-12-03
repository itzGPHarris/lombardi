// The household's saved state in live mode (spec §21, issue B2): one JSON document per household,
// kept in the plans table. The browser and the Netlify function both import this file, so the
// document's shape is written once.
//
// The document holds where the household stands in its week and what she has done there, not a
// copy of the seed. Every screen works the plan out from the seed, the moment and the steps
// played, so those, with her ticks, notes, reminders, card answers and what she has opened, are
// the whole of what changes. Navigation and anything that lasts only while she looks at a screen,
// such as the tab, an open sheet or the text in the capture bar, is never saved.

export const DOCUMENT_SCHEMA = 1;

// The most a saved document may weigh, so a public function can't be used to store anything large.
export const MAX_DOCUMENT_BYTES = 64 * 1024;

// The live coach's records (spec §21, standing decision 4; issue B9): what she gave the coach, the
// items it added, its read-backs and answers, and the coach cards it wrote for a decline nobody
// scripted. They are laid over the scripted plan by src/live/coachItems.js. The key is optional, so a
// document saved before live mode stage 4 still opens. The caps keep the whole document under
// MAX_DOCUMENT_BYTES with every list full (tests/live/coach-items.test.js).
export const COACH_CAPS = { captures: 6, items: 14, messages: 6, cards: 3 };
// The longest each kind of string may be, in characters: the coach's paragraph and what she typed, one
// line (a question, a note, a backup), a title, a source's name and a button's label.
export const COACH_LENGTHS = { text: 600, line: 200, title: 120, source: 80, label: 60, basedOn: 5 };
export const COACH_TEXT_MAX = COACH_LENGTHS.text;
export function emptyCoach() {
  return { captures: [], items: [], messages: [], cards: [] };
}

// The parts of Today's state that are saved (src/demo/session.js, emptyToday).
const TODAY_KEYS = ['ticks', 'removed', 'added', 'reminders', 'cardAnswers', 'leaveOverrides'];

// Builds a document with its keys in one fixed order, so two documents for the same state always
// serialize the same way and an unchanged state is never written twice.
export function buildDocument({ seedId, fixturesVersion, momentId, played = 0, at = null, finishedOnboarding = false,
  draftOutcome = null, today = {}, gamePlan = {}, team = {}, kids = {}, coach = null }) {
  const document = {
    schema: DOCUMENT_SCHEMA,
    seedId,
    fixturesVersion,
    momentId,
    played,
    at,
    finishedOnboarding,
    draftOutcome,
    today: {
      ...Object.fromEntries(TODAY_KEYS.map((key) => [key, today[key] ?? {}])),
      branch: today.branch ?? null,
    },
    gamePlan: { opened: gamePlan.opened ?? [], notes: gamePlan.notes ?? {} },
    team: { seen: team.seen ?? {} },
    kids: { opened: kids.opened ?? [] },
  };
  // Written only once the coach has added something, so a document with no coach records is the same
  // as one saved before stage 4.
  if (coach && Object.keys(COACH_CAPS).some((key) => coach[key]?.length)) {
    document.coach = Object.fromEntries(Object.keys(COACH_CAPS).map((key) => [key, coach[key] ?? []]));
  }
  return document;
}

// The state a moment starts in, which is what seeding, Reset and a jump write (spec §21).
export function freshDocument(seed, momentId) {
  return buildDocument({ seedId: seed.meta.id, fixturesVersion: seed.meta.fixturesVersion, momentId });
}

// The moments a household can be seeded at: those the seed holds state for (spec §15, issue X6).
export function seedableMoments(seed) {
  return seed.moments.filter((moment) => moment.state).map((moment) => moment.id);
}

// Serializes with sorted keys, for comparing two documents.
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isStringArray = (value) => Array.isArray(value) && value.every((entry) => typeof entry === 'string');

// Checks a document before it is written or after it is read. Returns a list of problems, empty
// when the document is sound. The function refuses any document with a problem.
export function documentProblems(document, seed) {
  if (!isObject(document)) return ['The document is not an object.'];
  const problems = [];
  const expected = Object.keys(freshDocument(seed, seed.moments[0].id));
  const keys = Object.keys(document);
  for (const key of keys) if (!expected.includes(key) && key !== 'coach') problems.push(`Unexpected key: ${key}.`);
  for (const key of expected) if (!keys.includes(key)) problems.push(`Missing key: ${key}.`);
  if (document.schema !== DOCUMENT_SCHEMA) problems.push(`Unknown schema: ${document.schema}.`);
  if (document.seedId !== seed.meta.id) problems.push(`Wrong seed: ${document.seedId}.`);
  if (!seedableMoments(seed).includes(document.momentId)) problems.push(`Unknown moment: ${document.momentId}.`);
  if (!Number.isInteger(document.played) || document.played < 0) problems.push('played is not a whole number.');
  if (typeof document.finishedOnboarding !== 'boolean') problems.push('finishedOnboarding is not true or false.');
  if (!isObject(document.today) || !TODAY_KEYS.every((key) => isObject(document.today[key]))) problems.push('today is not in its shape.');
  if (!isObject(document.gamePlan) || !isStringArray(document.gamePlan.opened) || !isObject(document.gamePlan.notes)) problems.push('gamePlan is not in its shape.');
  if (!isObject(document.team) || !isObject(document.team.seen)) problems.push('team is not in its shape.');
  if (!isObject(document.kids) || !isStringArray(document.kids.opened)) problems.push('kids is not in its shape.');
  if (document.coach !== undefined) problems.push(...coachProblems(document.coach));
  if (new TextEncoder().encode(JSON.stringify(document)).length > MAX_DOCUMENT_BYTES) problems.push('The document is too large.');
  return problems;
}

const isText = (value, max = COACH_TEXT_MAX) => typeof value === 'string' && value.length <= max;
const isTextOrNull = (value, max) => value === null || isText(value, max);
const isId = (value) => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isDemoTime = (value) => isObject(value) && Number.isInteger(value.week) && DAY_IDS.includes(value.day)
  && (value.time === null || /^\d{2}:\d{2}$/.test(value.time ?? ''));

// Each coach record's shape (src/live/coachItems.js).
const RECORD_CHECKS = {
  captures: (entry) => isId(entry.id) && isDemoTime(entry.at) && ['typed', 'photo'].includes(entry.entry)
    && ['today', 'coach', 'game-plan'].includes(entry.surface) && isText(entry.text) && typeof entry.hadImage === 'boolean'
    && isText(entry.sourceName, COACH_LENGTHS.source),
  items: (entry) => isId(entry.id) && isId(entry.capture) && isStringArray(entry.children) && isText(entry.title, COACH_LENGTHS.title)
    && isDemoTime(entry.time) && ['hers', 'suggested'].includes(entry.joins)
    && ['hers', 'suggested', 'added', 'dismissed'].includes(entry.state)
    && ['sure', 'unsure'].includes(entry.sure) && isText(entry.sureNote, COACH_LENGTHS.line),
  messages: (entry) => isId(entry.id) && isId(entry.capture) && ['read-back', 'answer'].includes(entry.kind)
    && ['today', 'coach', 'game-plan'].includes(entry.surface) && isText(entry.text) && isTextOrNull(entry.question, COACH_LENGTHS.line)
    && isStringArray(entry.basedOn) && entry.basedOn.length <= COACH_LENGTHS.basedOn && entry.basedOn.every((line) => line.length <= COACH_LENGTHS.line) && (entry.callPersonId === null || isId(entry.callPersonId))
    && (entry.day === null || isDemoTime(entry.day)) && isObject(entry.offer ?? {}),
  cards: (entry) => isId(entry.id) && isId(entry.requestKey) && Number.isInteger(entry.revision) && isId(entry.item)
    && ['asking', 'ready', 'failed'].includes(entry.state)
    && (entry.state !== 'ready' || (isDemoTime(entry.day) && isText(entry.text) && Array.isArray(entry.backups))),
};

export function coachProblems(coach) {
  if (!isObject(coach)) return ['coach is not in its shape.'];
  const problems = [];
  for (const key of Object.keys(coach)) if (!(key in COACH_CAPS)) problems.push(`Unexpected coach key: ${key}.`);
  for (const [key, cap] of Object.entries(COACH_CAPS)) {
    const list = coach[key];
    if (!Array.isArray(list)) { problems.push(`coach.${key} is not a list.`); continue; }
    if (list.length > cap) problems.push(`coach.${key} holds more than ${cap}.`);
    if (!list.every((entry) => isObject(entry) && RECORD_CHECKS[key](entry))) problems.push(`coach.${key} is not in its shape.`);
  }
  return problems;
}
