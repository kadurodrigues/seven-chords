-- Sharing a setlist with bandmates, view only. The owner invites an email; whoever
-- signs in with that email can read the setlist, its running order and the songs
-- in it, and nothing else from the owner's library. Each person keeps their own
-- key and capo for songs shared with them.
--
-- Invites match the email in the sign-in token, so keep "Confirm email" on in the
-- Email provider: an unconfirmed sign-up can't sign in, so it can't claim an invite.

-- The signed-in user's email, lower-cased, as invites are stored.
create function public.my_email()
returns text
language sql
stable
set search_path = ''
as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', ''));
$$;

-- Shares ---------------------------------------------------------------------------

create table public.setlist_shares (
  id uuid primary key default gen_random_uuid(),
  setlist_id uuid not null references public.setlists (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null check (
    email = lower(btrim(email)) and length(email) between 3 and 320 and email like '%_@_%'
  ),
  -- How the bandmate sees who shared it ("Shared by Carlos"), copied at invite time
  -- because one user can't read another's profile.
  owner_name text not null default '' check (length(owner_name) <= 200),
  created_at timestamptz not null default now(),
  -- When the bandmate first opened it; until then it's marked new.
  seen_at timestamptz,
  unique (setlist_id, email)
);

create index setlist_shares_email_idx on public.setlist_shares (email);
create index setlist_shares_owner_idx on public.setlist_shares (owner_id);

-- Whether the signed-in user was invited to a setlist. Security definer, so the
-- policies below can ask without each table's policies looking up the others.
create function public.shared_with_me(setlist uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.setlist_shares
    where setlist_id = setlist and email = public.my_email()
  );
$$;

-- Whether a song is in any setlist shared with the signed-in user.
create function public.song_shared_with_me(song uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.setlist_songs ss
    join public.setlist_shares sh on sh.setlist_id = ss.setlist_id
    where ss.song_id = song and sh.email = public.my_email()
  );
$$;

revoke execute on function public.my_email(), public.shared_with_me(uuid),
  public.song_shared_with_me(uuid) from public, anon;
grant execute on function public.my_email(), public.shared_with_me(uuid),
  public.song_shared_with_me(uuid) to authenticated;

alter table public.setlist_shares enable row level security;

-- The owner invites and removes people, on their own setlists only.
create policy "Share own setlists" on public.setlist_shares
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.setlists s
    where s.id = setlist_shares.setlist_id and s.user_id = (select auth.uid())
  )
);

-- The bandmate sees their invites, marks them seen, and can leave (delete).
create policy "See shares with me" on public.setlist_shares
for select to authenticated
using (email = (select public.my_email()));

create policy "Mark shares with me seen" on public.setlist_shares
for update to authenticated
using (email = (select public.my_email()))
with check (email = (select public.my_email()));

create policy "Leave shares with me" on public.setlist_shares
for delete to authenticated
using (email = (select public.my_email()));

revoke all on public.setlist_shares from anon;
grant select, insert, delete on public.setlist_shares to authenticated;
-- Only seen_at can change: an invite can't be moved to another setlist or email.
grant update (seen_at) on public.setlist_shares to authenticated;

-- Read access for bandmates ----------------------------------------------------------
-- Select only: the existing "Own" policies still decide every write.

create policy "Read shared setlists" on public.setlists
for select to authenticated
using (public.shared_with_me(id));

create policy "Read shared setlist songs" on public.setlist_songs
for select to authenticated
using (public.shared_with_me(setlist_id));

create policy "Read shared songs" on public.songs
for select to authenticated
using (public.song_shared_with_me(id));

-- Each bandmate's own key and capo ---------------------------------------------------

-- Overrides a shared song's transpose and capo for one person; the owner's own
-- settings stay on the song.
create table public.song_settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  transpose smallint not null default 0 check (transpose between -11 and 11),
  capo smallint not null default 0 check (capo between 0 and 12),
  updated_at timestamptz not null default now(),
  primary key (user_id, song_id)
);

create index song_settings_song_idx on public.song_settings (song_id);

create trigger song_settings_set_updated_at
before insert or update on public.song_settings
for each row execute function public.set_updated_at();

alter table public.song_settings enable row level security;

create policy "Own song settings" on public.song_settings
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke all on public.song_settings from anon;
grant select, insert, update, delete on public.song_settings to authenticated;
