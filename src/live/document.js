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

// The parts of Today's state that are saved (src/demo/session.js, emptyToday).
const TODAY_KEYS = ['ticks', 'removed', 'added', 'reminders', 'cardAnswers', 'leaveOverrides'];

// Builds a document with its keys in one fixed order, so two documents for the same state always
// serialize the same way and an unchanged state is never written twice.
export function buildDocument({ seedId, fixturesVersion, momentId, played = 0, at = null, finishedOnboarding = false,
  draftOutcome = null, today = {}, gamePlan = {}, team = {}, kids = {} }) {
  return {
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
  for (const key of keys) if (!expected.includes(key)) problems.push(`Unexpected key: ${key}.`);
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
  if (new TextEncoder().encode(JSON.stringify(document)).length > MAX_DOCUMENT_BYTES) problems.push('The document is too large.');
  return problems;
}
