-- Live mode stage 2 (spec §21, issue B3): household_members, requests and row-level security.
-- Greg applies this file by hand in Supabase's SQL Editor, after the stage 1 file. It replaces stage
-- 1's function-only access: the browser now reaches the tables with the publishable key and the
-- signed-in adult's token, and these policies decide what each adult can read and write.
--
-- Supabase's default privileges grant every new table to anon and authenticated, so each table here
-- revokes everything first and grants only what its policies need. anon gets nothing anywhere.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- One adult's place in one household, with their role (spec §21, "Data model for the spike").
-- user_id is null for an adult with no test account, such as Claire.
create table public.household_members (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  role         text not null check (role in ('parent', 'circle')),
  created_at   timestamptz not null default now(),
  unique (household_id, user_id),
  -- Lets a request require a recipient from its own household.
  unique (id, household_id)
);
create index household_members_user_id on public.household_members (user_id);

comment on table public.household_members is 'Live mode: one adult''s place in one test household (spec §21).';

-- Membership checks for the policies. They are security definer, so a policy on household_members
-- can use them without recursing into its own policy. The search path is empty, so every name is
-- written in full.
create function private.is_member(h uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
                 where m.household_id = h and m.user_id = (select auth.uid()));
$$;

create function private.is_parent(h uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
                 where m.household_id = h and m.user_id = (select auth.uid()) and m.role = 'parent');
$$;

create function private.is_me(member uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
                 where m.id = member and m.user_id = (select auth.uid()));
$$;

revoke all on function private.is_member(uuid), private.is_parent(uuid), private.is_me(uuid) from public, anon;
grant execute on function private.is_member(uuid), private.is_parent(uuid), private.is_me(uuid) to authenticated;

-- households: an adult reads the households they belong to, and a parent records a re-seed. Only
-- the seed script, run in the SQL Editor, creates a household. The browser never reads the clock, so
-- a trigger sets seeded_at.
grant select on public.households to authenticated;
grant update (seeded_moment, fixtures_version) on public.households to authenticated;

create function private.stamp_household() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.seeded_at := now();
  return new;
end
$$;

create trigger households_stamp before update on public.households
  for each row execute function private.stamp_household();

create policy "members read their households" on public.households
  for select to authenticated using (private.is_member(id));
create policy "parents record a re-seed" on public.households
  for update to authenticated using (private.is_parent(id)) with check (private.is_parent(id));

-- household_members: an adult reads their own rows, and a parent reads every row in her household.
-- There is no insert, update or delete grant, so no one adds themselves or changes a role from the
-- browser.
revoke all on table public.household_members from anon, authenticated;
grant select on public.household_members to authenticated;
alter table public.household_members enable row level security;

create policy "adults read their own rows, parents read their household's" on public.household_members
  for select to authenticated using (user_id = (select auth.uid()) or private.is_parent(household_id));

-- plans: the household's parents read and write its plan, and only its document can change.
grant select on public.plans to authenticated;
grant insert (household_id, document) on public.plans to authenticated;
grant update (document) on public.plans to authenticated;

alter table public.plans add constraint plans_document_shape check (
  jsonb_typeof(document) = 'object'
  and document ?& array['schema', 'seedId', 'fixturesVersion', 'momentId', 'played', 'today', 'gamePlan', 'team', 'kids']
  and octet_length(document::text) <= 65536
);

-- The trigger refuses a document from another household's seed or with a moment out of form
-- (issue B16), and sets the version and time itself, so the version keeps counting up across a
-- re-seed (issue B9) and the browser can't set either.
create function private.stamp_plan() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.document->>'seedId' is distinct from (select h.seed_id from public.households h where h.id = new.household_id) then
    raise exception 'The plan''s seedId does not match its household.' using errcode = 'check_violation';
  end if;
  if coalesce(new.document->>'momentId', '') !~ '^C-[0-9]{2}[a-z]?$' then
    raise exception 'The plan''s momentId is not a moment.' using errcode = 'check_violation';
  end if;
  new.version := case when tg_op = 'UPDATE' then old.version + 1 else 1 end;
  new.updated_at := now();
  return new;
end
$$;

create trigger plans_stamp before insert or update on public.plans
  for each row execute function private.stamp_plan();

create policy "parents read their household's plan" on public.plans
  for select to authenticated using (private.is_parent(household_id));
create policy "parents start their household's plan" on public.plans
  for insert to authenticated with check (private.is_parent(household_id));
create policy "parents write their household's plan" on public.plans
  for update to authenticated using (private.is_parent(household_id)) with check (private.is_parent(household_id));

-- requests: one request from a parent to one adult in the same household, holding exactly what she
-- sent (spec §9, "Request"). The parent who sent it and the adult it went to read it, and no one
-- else does. Answering it, an update by the recipient, arrives with stage 3 (issue B4).
create table public.requests (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  sender_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sender_name  text not null check (char_length(sender_name) between 1 and 40),
  recipient_id uuid not null,
  heading      text not null check (char_length(heading) <= 500),
  text         text not null check (char_length(text) <= 4000),
  -- The plan items it covers, by ID, and the channel, as the seed writes them (spec §16).
  items        text[] not null check (cardinality(items) between 1 and 20),
  channel      text not null check (channel in ('in-mvp', 'text-link', 'handoff')),
  state        text not null default 'sent' check (state in ('sent', 'accepted', 'declined')),
  answers      jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  -- The demo time she sent it, as the seed writes demo times, such as {"week":0,"day":"mon","time":"06:40"}.
  sent         jsonb not null check (jsonb_typeof(sent) = 'object'),
  created_at   timestamptz not null default now(),
  foreign key (recipient_id, household_id) references public.household_members (id, household_id) on delete cascade
);
create index requests_recipient_id on public.requests (recipient_id);

comment on table public.requests is 'Live mode: requests from a parent to one adult (spec §9, §21). Invented data only.';

revoke all on table public.requests from anon, authenticated;
grant select, delete on public.requests to authenticated;
grant insert (household_id, sender_id, sender_name, recipient_id, heading, text, items, channel, sent)
  on public.requests to authenticated;
alter table public.requests enable row level security;

create policy "the sender and the adult it went to read a request" on public.requests
  for select to authenticated using (
    (sender_id = (select auth.uid()) and private.is_parent(household_id)) or private.is_me(recipient_id)
  );
create policy "parents send requests as themselves" on public.requests
  for insert to authenticated with check (sender_id = (select auth.uid()) and private.is_parent(household_id));
create policy "the sender takes back a request" on public.requests
  for delete to authenticated using (sender_id = (select auth.uid()) and private.is_parent(household_id));
