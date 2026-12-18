-- Email signup list for bactesign.ai
-- Run this once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query).
--
-- The published site carries the anon key, so the table is locked down here: that key
-- may add one row and may not read, change or delete anything. Only the service_role
-- key (kept off the website, used by scripts/export tools) can read the list.

create table if not exists public.signups (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  name          text,
  organization  text,
  source        text not null default 'bactesign.ai',
  created_at    timestamptz not null default now(),
  constraint signups_email_shape check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  constraint signups_email_len   check (char_length(email) between 3 and 254),
  constraint signups_name_len    check (name is null or char_length(name) <= 120),
  constraint signups_org_len     check (organization is null or char_length(organization) <= 160)
);

-- One row per address, compared without regard to capitals.
create unique index if not exists signups_email_unique on public.signups (lower(email));
create index if not exists signups_created_at_idx on public.signups (created_at desc);

alter table public.signups enable row level security;

-- Table privileges: insert only for the keys the website can hold.
revoke all on table public.signups from anon, authenticated;
grant insert on table public.signups to anon, authenticated;

-- Row-level security: anyone may add themselves, tagged with where they signed up.
-- There is deliberately no select, update or delete policy.
drop policy if exists "signup insert from the public site" on public.signups;
create policy "signup insert from the public site"
  on public.signups
  for insert
  to anon, authenticated
  with check (
    source = 'bactesign.ai'
    and name is not null
    and char_length(btrim(name)) between 2 and 120
  );
