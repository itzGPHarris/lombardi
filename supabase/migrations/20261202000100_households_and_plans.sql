-- Live mode stage 1 (spec §21, issue B2): the households and plans tables.
-- Greg applies this file by hand in Supabase's SQL Editor. It is safe to run once on an empty
-- project, and it stops with an error rather than changing anything if the tables already exist.
--
-- Row-level security is on for both tables and there are no policies yet, so nothing can be read
-- or written from the browser with the publishable key. The Netlify function
-- netlify/functions/household.js uses the secret key, which bypasses row-level security, and
-- touches only the test household with the slug 'charlotte'. Stage 2 (B3) adds household_members
-- and the policies that let a signed-in adult read their own household.

create table public.households (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),
  -- The seed file the household came from, such as 'charlotte'.
  seed_id          text not null,
  -- meta.fixturesVersion of that seed, so a stale household can be told from a current one.
  fixtures_version text not null,
  -- The moment it was last seeded at, such as 'C-01'. Reset and a jump in live mode re-seed it.
  seeded_moment    text not null,
  seeded_at        timestamptz not null default now(),
  created_at       timestamptz not null default now()
);

comment on table public.households is 'Live mode test households (spec §21). Invented data only.';

create table public.plans (
  household_id uuid primary key references public.households (id) on delete cascade,
  -- The household's session state as one document: the moment, the steps played and what she has
  -- done there (src/live/document.js). Not a copy of the seed.
  document     jsonb not null,
  -- Goes up on every write. Stage 1 is last-write-wins; stage 3 (B4) uses it to refuse a stale write.
  version      integer not null default 1,
  updated_at   timestamptz not null default now()
);

comment on table public.plans is 'Live mode plans, one document per test household (spec §21).';

alter table public.households enable row level security;
alter table public.plans enable row level security;

-- No policies on purpose. Revoking the grants as well means a policy added by mistake still can't
-- open either table to the browser before stage 2 grants access deliberately.
revoke all on table public.households from anon, authenticated;
revoke all on table public.plans from anon, authenticated;
