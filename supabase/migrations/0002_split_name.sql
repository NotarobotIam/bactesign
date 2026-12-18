-- Split the signup name into first and last name.
-- Run this once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query).
--
-- Run PART A before the new website goes live: until these columns exist, PostgREST
-- rejects an insert that mentions them. (The site falls back to sending the single
-- name field if that happens, so no signup is lost either way.)
--
-- PART B is optional and tightens the insert policy so both names are required at the
-- database, not only in the form. Leave it until any still-open older page has gone.

-- ============================== PART A ==============================

alter table public.signups
  add column if not exists first_name text,
  add column if not exists last_name  text;

alter table public.signups drop constraint if exists signups_first_name_len;
alter table public.signups drop constraint if exists signups_last_name_len;
alter table public.signups
  add constraint signups_first_name_len
    check (first_name is null or char_length(first_name) between 1 and 60),
  add constraint signups_last_name_len
    check (last_name is null or char_length(last_name) between 1 and 60);

-- Backfill the rows collected before the split. Everything up to the first space is
-- the first name; the rest is the last name. A single-word name leaves last_name null
-- rather than guessing at one.
update public.signups
set
  first_name = coalesce(first_name, nullif(split_part(btrim(name), ' ', 1), '')),
  last_name  = coalesce(last_name,  nullif(btrim(regexp_replace(btrim(name), '^\S+\s*', '')), ''))
where name is not null
  and (first_name is null or last_name is null);

-- The insert policy still accepts the older shape, so a page loaded before the change
-- keeps working. first_name / last_name are validated when they are sent.
drop policy if exists "signup insert from the public site" on public.signups;
create policy "signup insert from the public site"
  on public.signups
  for insert
  to anon, authenticated
  with check (
    source = 'bactesign.ai'
    and name is not null
    and char_length(btrim(name)) between 2 and 120
    and (first_name is null or char_length(btrim(first_name)) between 1 and 60)
    and (last_name  is null or char_length(btrim(last_name))  between 1 and 60)
  );

-- ============================== PART B ==============================
-- Run this later, once every visitor is on the new form, to require both names.
--
-- drop policy if exists "signup insert from the public site" on public.signups;
-- create policy "signup insert from the public site"
--   on public.signups
--   for insert
--   to anon, authenticated
--   with check (
--     source = 'bactesign.ai'
--     and name is not null and char_length(btrim(name)) between 2 and 120
--     and first_name is not null and char_length(btrim(first_name)) between 1 and 60
--     and last_name  is not null and char_length(btrim(last_name))  between 1 and 60
--   );
