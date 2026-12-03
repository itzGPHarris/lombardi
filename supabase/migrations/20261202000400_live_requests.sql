-- Live mode stage 3 (spec §9 and §21, issue B4): live requests between two devices.
-- Greg applies this file by hand in Supabase's SQL Editor, after 20261202000300. It runs once: a
-- second run stops on the column household_members.person_id, which already exists, and changes
-- nothing.
--
-- What it adds:
--   household_members  person_id, the people role (issue B17), and rows for Min-jung and Ms. Reyes
--   requests           request_key, lines and revision, Realtime, and answering through two doors
--   request_links      the hash of a token for someone without MVP, with an expiry
--
-- Answering has one rule, private.apply_answers, and two doors to it: public.answer_request for the
-- signed-in adult the request went to, and public.answer_request_by_link for the Netlify function
-- netlify/functions/request-link.js, which alone holds the secret key. Nobody gets an update grant on
-- requests, so no answer reaches the table any other way.

begin;

-- ---------------------------------------------------------------------------------------------
-- household_members: the seed person each row is, and the people role.

alter table public.household_members add column person_id text check (person_id ~ '^[a-z0-9-]{1,40}$');
alter table public.household_members add constraint household_members_person unique (household_id, person_id);

-- Greg decided on 2 December 2026 that her people get a role of their own (issue B17). No policy
-- names any role but parent, so people can do exactly what circle can: read their own row and the
-- requests sent to them.
alter table public.household_members drop constraint household_members_role_check;
alter table public.household_members add constraint household_members_role_check check (role in ('parent', 'circle', 'people'));

update public.household_members m set person_id = lower(m.name)
  from public.households h
  where h.id = m.household_id and h.slug in ('charlotte', 'edward') and m.name in ('Charlotte', 'Edward', 'Claire');

-- Min-jung, one of her people, and Ms. Reyes, in her circle, as the seed groups them. Neither has a
-- test account: Min-jung's answer plays from Play the next step in live mode, and Ms. Reyes answers on
-- the web page a link opens.
insert into public.household_members (household_id, user_id, name, role, person_id)
  select h.id, null, v.name, v.role, v.person_id
  from public.households h,
       (values ('Min-jung Park', 'people', 'min-jung'), ('Ms. Reyes', 'circle', 'ms-reyes')) as v (name, role, person_id)
  where h.slug = 'charlotte';

-- ---------------------------------------------------------------------------------------------
-- requests: what each item says, the seed request it is, and how many times it has been answered.

-- The seed request it is, such as 'req-edward-thu'. One row per request and household, so a second
-- Send or a reload never writes a second row.
alter table public.requests add column request_key text check (request_key ~ '^[a-z0-9-]{1,60}$');
alter table public.requests add constraint requests_key unique (household_id, request_key);

-- What each item says, as she sent it: [{ item, label, time: {week, day, time}, chips: [names] }].
-- The recipient's card and the web page are drawn from this row alone, never from her plan.
alter table public.requests add column lines jsonb check (
  jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20 and octet_length(lines::text) <= 8192
);

-- Goes up with every answer, so her browser can tell a first answer from a changed one.
alter table public.requests add column revision integer not null default 0;

grant insert (request_key, lines) on public.requests to authenticated;

-- Realtime sends a change only to a subscriber whose select policy lets them read the row.
alter publication supabase_realtime add table public.requests;

-- ---------------------------------------------------------------------------------------------
-- Answering: one rule.
--
-- p_answers is [{ "item": "<item id>", "answer": "yes" | "no" }], 1 to 20 of them, each item on the
-- request and given once. The note, at most 300 characters, goes with each item answered in this
-- submission. answers becomes { "<item>": { answer, note, at } }, where at is the request's own sent
-- demo time, so no answer carries a clock (AGENTS.md rule 2). The state is accepted when every item
-- is yes, declined when any is no, and sent while an item is unanswered.
create function private.apply_answers(p_request uuid, p_answers jsonb, p_note text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r       public.requests;
  entry   jsonb;
  seen    text[] := '{}';
  merged  jsonb;
  note    text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into r from public.requests where id = p_request for update;
  if not found then
    raise exception 'No such request.' using errcode = 'no_data_found';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) not between 1 and 20 then
    raise exception 'Answers must be a list of 1 to 20.' using errcode = 'check_violation';
  end if;
  if note is not null and char_length(note) > 300 then
    raise exception 'The note is too long.' using errcode = 'check_violation';
  end if;
  merged := r.answers;
  for entry in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(entry) is distinct from 'object'
       or not coalesce(entry->>'item' = any (r.items), false)
       or coalesce(entry->>'item' = any (seen), false)
       or coalesce(entry->>'answer', '') not in ('yes', 'no') then
      raise exception 'An answer is not for an item on this request.' using errcode = 'check_violation';
    end if;
    seen := seen || (entry->>'item');
    merged := merged || jsonb_build_object(entry->>'item', jsonb_build_object('answer', entry->>'answer', 'note', note, 'at', r.sent));
  end loop;
  update public.requests set
    answers = merged,
    revision = r.revision + 1,
    state = case
      when exists (select 1 from jsonb_each(merged) a where a.value->>'answer' = 'no') then 'declined'
      when (select count(*) from jsonb_each(merged)) = cardinality(r.items) then 'accepted'
      else 'sent'
    end
  where id = p_request;
end
$$;

revoke all on function private.apply_answers(uuid, jsonb, text) from public, anon, authenticated;

-- The first door: the signed-in adult the request went to, and no one else. The sender can't answer
-- her own request.
create function public.answer_request(p_request uuid, p_answers jsonb, p_note text default null) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.requests r where r.id = p_request and private.is_me(r.recipient_id)) then
    raise exception 'Only the adult a request went to can answer it.' using errcode = 'insufficient_privilege';
  end if;
  perform private.apply_answers(p_request, p_answers, p_note);
end
$$;

revoke all on function public.answer_request(uuid, jsonb, text) from public, anon;
grant execute on function public.answer_request(uuid, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- request_links: a token for someone without MVP. The token is 32 random bytes made in her browser
-- at Send and kept only in the link in her text message, after the # so it never reaches a server's
-- logs. Only its SHA-256 is stored, so the table can't be used to open a request. No one reads it:
-- the Netlify function exchanges a token through the two service-role functions below.

create table public.request_links (
  request_id uuid primary key references public.requests (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.request_links is 'Live mode: hashed links for someone without MVP (spec §9, §21). Read by no one directly.';

revoke all on table public.request_links from anon, authenticated;
grant insert (request_id, token_hash, expires_at) on public.request_links to authenticated;
alter table public.request_links enable row level security;

-- Seven days, by the database's clock (Greg, 2 December 2026). The browser never sends an expiry; a
-- link can be made to expire sooner only by asking for an earlier time, which the policy tests do to
-- show that an expired link gets nothing.
create function private.stamp_link() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.expires_at is null or new.expires_at > now() + interval '7 days' then
    new.expires_at := now() + interval '7 days';
  end if;
  return new;
end
$$;

create trigger request_links_stamp before insert on public.request_links
  for each row execute function private.stamp_link();

create policy "the sender makes a link for her text-link request" on public.request_links
  for insert to authenticated with check (
    exists (select 1 from public.requests r
            where r.id = request_id and r.channel = 'text-link'
              and r.sender_id = (select auth.uid()) and private.is_parent(r.household_id))
  );

-- The request a link opens, or null when the hash is unknown or the link has expired. It returns what
-- the web page shows and nothing else: no ID, no household, no recipient and no other request.
create function public.request_for_link(p_token_hash text) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'senderName', r.sender_name, 'heading', r.heading, 'text', r.text, 'lines', r.lines,
    'sent', r.sent, 'answers', r.answers, 'channel', r.channel)
  from public.request_links l join public.requests r on r.id = l.request_id
  where l.token_hash = p_token_hash and l.expires_at > now();
$$;

-- The second door: answers through a link, then the request as it now stands. Null when the hash is
-- unknown or the link has expired.
create function public.answer_request_by_link(p_token_hash text, p_answers jsonb, p_note text default null) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  select l.request_id into target from public.request_links l
    where l.token_hash = p_token_hash and l.expires_at > now();
  if target is null then
    return null;
  end if;
  perform private.apply_answers(target, p_answers, p_note);
  return public.request_for_link(p_token_hash);
end
$$;

revoke all on function public.request_for_link(text), public.answer_request_by_link(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.request_for_link(text), public.answer_request_by_link(text, jsonb, text) to service_role;

commit;
