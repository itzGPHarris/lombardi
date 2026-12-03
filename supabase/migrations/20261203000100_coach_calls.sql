-- Live mode stage 4 (spec §21, issue B5): the coach's cost log, and the plan document's coach records.
-- Greg applies this file by hand in Supabase's SQL Editor, after the four files before it.
--
-- coach_calls holds one row for every call netlify/functions/coach.js makes to the model, with its
-- kind, tokens, cost, time taken and voice check result. It never holds the text of a capture, a
-- question, a read-back or an answer. Row-level security is on and nothing is granted to anon or
-- authenticated, so only the function's secret key reads or writes it, and the team reads it here.

create table public.coach_calls (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  household_id       uuid references public.households (id) on delete set null,
  user_id            uuid references auth.users (id) on delete set null,
  -- capture, question or decline from the app, and report from scripts/coach-report.mjs.
  kind               text not null check (kind in ('capture', 'question', 'decline', 'report')),
  surface            text check (surface in ('today', 'coach', 'game-plan')),
  model              text not null check (char_length(model) <= 80),
  input_tokens       integer not null default 0 check (input_tokens >= 0),
  output_tokens      integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens  integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  cost_usd           numeric(10, 6) not null default 0 check (cost_usd >= 0),
  duration_ms        integer not null check (duration_ms >= 0),
  outcome            text not null check (outcome in ('ok', 'timeout', 'error', 'refusal', 'invalid')),
  voice_passed       boolean,
  -- The voice check's rule names only, such as em-dash or coach-planner-word, never the line.
  voice_rules        text[] not null default '{}' check (cardinality(voice_rules) <= 10),
  had_image          boolean not null default false
);
create index coach_calls_created_at on public.coach_calls (created_at);

comment on table public.coach_calls is 'Live mode: one row per live coach call, with its cost and never its text (spec §21).';

alter table public.coach_calls enable row level security;
revoke all on table public.coach_calls from anon, authenticated;

-- The plan document may now hold the live coach's records under "coach" (src/live/document.js). The
-- trigger also refuses a document whose coach key is not an object of four lists, so a write from the
-- browser can't put anything else there. The size check on plans already caps the whole document.
create or replace function private.stamp_plan() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.document->>'seedId' is distinct from (select h.seed_id from public.households h where h.id = new.household_id) then
    raise exception 'The plan''s seedId does not match its household.' using errcode = 'check_violation';
  end if;
  if coalesce(new.document->>'momentId', '') !~ '^C-[0-9]{2}[a-z]?$' then
    raise exception 'The plan''s momentId is not a moment.' using errcode = 'check_violation';
  end if;
  if new.document ? 'coach' and not (
    jsonb_typeof(new.document->'coach') = 'object'
    and (select count(*) from jsonb_object_keys(new.document->'coach') k where k not in ('captures', 'items', 'messages', 'cards')) = 0
    and coalesce(jsonb_typeof(new.document->'coach'->'captures'), 'array') = 'array'
    and coalesce(jsonb_typeof(new.document->'coach'->'items'), 'array') = 'array'
    and coalesce(jsonb_typeof(new.document->'coach'->'messages'), 'array') = 'array'
    and coalesce(jsonb_typeof(new.document->'coach'->'cards'), 'array') = 'array'
  ) then
    raise exception 'The plan''s coach records are not in their shape.' using errcode = 'check_violation';
  end if;
  new.version := case when tg_op = 'UPDATE' then old.version + 1 else 1 end;
  new.updated_at := now();
  return new;
end
$$;
