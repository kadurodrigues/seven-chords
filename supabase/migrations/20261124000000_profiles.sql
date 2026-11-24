-- Each person's name as bandmates will see it, instead of their email: a first and
-- last name they set on their profile page (or when signing up), and their Google
-- picture. Never the email, so a profile can later be shown to people who don't
-- know it (finding bandmates by name).
--
-- Rows are made by the database, never the app: when an account is created, from
-- what sign-up sent (first_name, last_name) or what Google sends (given_name,
-- family_name, or a full name split at its first space). For now each person reads
-- and edits only their own.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null default '' check (
    first_name = btrim(first_name) and length(first_name) <= 60
  ),
  last_name text not null default '' check (
    last_name = btrim(last_name) and length(last_name) <= 60
  ),
  -- Google's picture; empty for accounts with a password only.
  avatar_url text not null default '' check (
    avatar_url = '' or (avatar_url like 'https://%' and length(avatar_url) <= 2000)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before insert or update on public.profiles
for each row execute function public.set_updated_at();

-- A name part from an account's metadata: trimmed, and cut to fit.
create function public.profile_text(value text, max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(left(btrim(coalesce(value, '')), max));
$$;

-- Makes the profile when an account is created, and keeps its picture up to date
-- when Google sends a new one at sign-in. The name is only filled in once: after
-- that it's the person's own to change.
create function public.sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  full_name text := btrim(coalesce(meta ->> 'full_name', meta ->> 'name', ''));
  given text := coalesce(
    nullif(btrim(meta ->> 'first_name'), ''),
    nullif(btrim(meta ->> 'given_name'), ''),
    split_part(full_name, ' ', 1)
  );
  family text := coalesce(
    nullif(btrim(meta ->> 'last_name'), ''),
    nullif(btrim(meta ->> 'family_name'), ''),
    case when position(' ' in full_name) > 0
      then substr(full_name, position(' ' in full_name) + 1) else '' end
  );
  picture text := coalesce(nullif(meta ->> 'avatar_url', ''), meta ->> 'picture', '');
begin
  if picture not like 'https://%' or length(picture) > 2000 then
    picture := '';
  end if;
  insert into public.profiles (id, first_name, last_name, avatar_url)
  values (
    new.id,
    public.profile_text(given, 60),
    public.profile_text(family, 60),
    picture
  )
  on conflict (id) do update
    set avatar_url = excluded.avatar_url
    where excluded.avatar_url <> '' and profiles.avatar_url <> excluded.avatar_url;
  return new;
end;
$$;

revoke execute on function public.sync_profile() from public, anon, authenticated;

create trigger on_auth_user_profile
after insert or update of raw_user_meta_data on auth.users
for each row execute function public.sync_profile();

-- Everyone who already has an account.
insert into public.profiles (id, first_name, last_name, avatar_url)
select
  u.id,
  public.profile_text(coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'first_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'given_name'), ''),
    split_part(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ' ', 1)
  ), 60),
  public.profile_text(coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'last_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'family_name'), ''),
    substring(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')) from ' (.*)$')
  ), 60),
  case
    when coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', '') like 'https://%'
      then left(coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture'), 2000)
    else ''
  end
from auth.users u
on conflict (id) do nothing;

alter table public.profiles enable row level security;

create policy "Read own profile" on public.profiles
for select to authenticated
using (id = (select auth.uid()));

create policy "Edit own profile" on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- Only the name: the picture comes from Google, and the row from the trigger.
grant update (first_name, last_name) on public.profiles to authenticated;
