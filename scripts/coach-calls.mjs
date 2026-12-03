// Prints today's live coach calls from coach_calls, counted from midnight in America/Los_Angeles as the
// limit is, with each call's kind, outcome, tokens, cost, time taken and voice check result. The table
// holds no text, so neither does this (spec §21, issue B5).
//
//   npx netlify dev:exec node scripts/coach-calls.mjs [--all]
//
// --all prints every call, not only today's.

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('Run with: npx netlify dev:exec node scripts/coach-calls.mjs');
  process.exit(1);
}

function startOfDay(nowMs) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(nowMs)).map((part) => [part.type, part.value]));
  return new Date(nowMs - (((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + (nowMs % 1000)));
}

const since = process.argv.includes('--all') ? '' : `&created_at=gte.${encodeURIComponent(startOfDay(Date.now()).toISOString())}`;
const columns = 'created_at,kind,surface,model,outcome,input_tokens,cache_read_tokens,cache_write_tokens,output_tokens,cost_usd,duration_ms,voice_passed,voice_rules,had_image';
const response = await fetch(`${url}/rest/v1/coach_calls?select=${columns}&order=created_at.asc${since}`, {
  headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) },
});
if (!response.ok) {
  console.error(`coach_calls could not be read (${response.status}). Has supabase/migrations/20261203000100_coach_calls.sql been applied?`);
  process.exit(1);
}
const rows = await response.json();
console.log('| When (UTC) | Kind | Surface | Outcome | In | Cached | Written | Out | Cost | Time | Voice | Photo |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const row of rows) {
  const voice = row.voice_passed === null ? 'n/a' : row.voice_passed ? 'passed' : `failed: ${row.voice_rules.join(', ')}`;
  console.log(`| ${row.created_at.slice(0, 19)} | ${row.kind} | ${row.surface ?? ''} | ${row.outcome} | ${row.input_tokens} | ${row.cache_read_tokens} | ${row.cache_write_tokens} | ${row.output_tokens} | $${Number(row.cost_usd).toFixed(4)} | ${(row.duration_ms / 1000).toFixed(1)} s | ${voice} | ${row.had_image ? 'yes' : ''} |`);
}
const total = rows.reduce((sum, row) => sum + Number(row.cost_usd), 0);
console.log(`\n${rows.length} calls, $${total.toFixed(4)}${since ? ' today' : ''}, limit $${process.env.COACH_DAILY_LIMIT_USD ?? '?'}.`);
