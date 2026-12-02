-- Live mode stage 2 (spec §21, issue B3): the test households' adults, and Edward's own household.
-- Greg applies this file by hand in Supabase's SQL Editor, after 20261202000200. It runs once: a
-- second run stops on the unique slug 'edward' and changes nothing.
--
-- The two user IDs are the test accounts Greg created in Authentication, Users. They are useless
-- without the accounts' passwords, which live only in Greg's .env and password manager.
do $$
declare
  charlotte_id   uuid := '0ca7e31e-3983-4f55-bfd7-23c31fb330a0';
  edward_id      uuid := '9d54828f-d8d6-4331-bcf0-c2c56cc62b18';
  charlotte_home uuid;
  edward_home    uuid;
begin
  -- Charlotte's household from stage 1, created here if it was never seeded. 3.49 is the seed's
  -- meta.fixturesVersion, which a re-seed writes again.
  insert into public.households (slug, seed_id, fixtures_version, seeded_moment)
    values ('charlotte', 'charlotte', '3.49', 'C-01')
    on conflict (slug) do nothing;
  select id into charlotte_home from public.households where slug = 'charlotte';

  -- Edward's own household. No fixtures exist for it, so it reuses Charlotte's seed and starts at
  -- C-04, so his browser shows a different moment from hers (issue B15).
  insert into public.households (slug, seed_id, fixtures_version, seeded_moment)
    values ('edward', 'charlotte', '3.49', 'C-04')
    returning id into edward_home;

  -- In Charlotte's household Edward is in her circle, so he reads the household, his own row and
  -- the requests sent to him, but not her plan. In his own household he is the parent.
  insert into public.household_members (household_id, user_id, name, role) values
    (charlotte_home, charlotte_id, 'Charlotte', 'parent'),
    (charlotte_home, edward_id,    'Edward',    'circle'),
    (charlotte_home, null,         'Claire',    'circle'),
    (edward_home,    edward_id,    'Edward',    'parent');
end
$$;
