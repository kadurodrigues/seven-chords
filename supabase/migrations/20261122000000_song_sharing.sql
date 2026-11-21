-- Sharing a single song with a bandmate, view only, without a setlist. Works like
-- setlist sharing (20261030000000_setlist_sharing.sql): the owner invites an email,
-- and whoever signs in with that email can read the song. Reading the song is what
-- lets them hear its recording and Mixer parts and follow its sync marks: the
-- song-audio storage policy defers to the songs table.

create table public.song_shares (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null check (
    email = lower(btrim(email)) and length(email) between 3 and 320 and email like '%_@_%'
  ),
  -- How the bandmate sees who shared it, copied at invite time (one user can't
  -- read another's profile).
  owner_name text not null default '' check (length(owner_name) <= 200),
  created_at timestamptz not null default now(),
  -- When the bandmate first opened it; until then it's marked new.
  seen_at timestamptz,
  unique (song_id, email)
);

create index song_shares_email_idx on public.song_shares (email);
create index song_shares_owner_idx on public.song_shares (owner_id);

-- A song is readable by a bandmate when it's in a setlist shared with them, or
-- shared with them on its own.
create or replace function public.song_shared_with_me(song uuid)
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
  ) or exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.email = public.my_email()
  );
$$;

alter table public.song_shares enable row level security;

-- The owner invites and removes people, on their own songs only.
create policy "Share own songs" on public.song_shares
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.songs s
    where s.id = song_shares.song_id and s.user_id = (select auth.uid())
  )
);

-- The bandmate sees their invites, marks them seen, and can leave (delete).
create policy "See song shares with me" on public.song_shares
for select to authenticated
using (email = (select public.my_email()));

create policy "Mark song shares with me seen" on public.song_shares
for update to authenticated
using (email = (select public.my_email()))
with check (email = (select public.my_email()));

create policy "Leave song shares with me" on public.song_shares
for delete to authenticated
using (email = (select public.my_email()));

revoke all on public.song_shares from anon;
grant select, insert, delete on public.song_shares to authenticated;
-- Only seen_at can change: an invite can't be moved to another song or email.
grant update (seen_at) on public.song_shares to authenticated;
