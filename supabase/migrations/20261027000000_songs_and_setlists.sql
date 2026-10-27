-- Songs and setlists. Row-level security limits every table to the signed-in
-- user's rows, so the browser can talk to the database directly with the
-- publishable key.

-- updated_at is set by the database, never the client.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Songs --------------------------------------------------------------------------

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  artist text not null default '' check (length(artist) <= 300),
  -- The key as written in the song, before transposing.
  key text not null default '' check (length(key) <= 12),
  capo smallint not null default 0 check (capo between 0 and 12),
  -- Semitones the song is shown transposed by, so it opens in the key it's played in.
  transpose smallint not null default 0 check (transpose between -11 and 11),
  -- The song in ChordPro.
  content text not null default '' check (length(content) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index songs_user_title_idx on public.songs (user_id, lower(title));

create trigger songs_set_updated_at
before insert or update on public.songs
for each row execute function public.set_updated_at();

-- Setlists -----------------------------------------------------------------------

create table public.setlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  gig_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index setlists_user_date_idx on public.setlists (user_id, gig_date desc);

create trigger setlists_set_updated_at
before insert or update on public.setlists
for each row execute function public.set_updated_at();

-- A setlist points at songs in the library rather than copying them, so fixing a
-- song fixes it in every setlist. The same song may appear twice (a reprise).
-- user_id is denormalised so the policy doesn't need a join to read rows.
create table public.setlist_songs (
  id uuid primary key default gen_random_uuid(),
  setlist_id uuid not null references public.setlists (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Sort key. Moving a song gives it a value between its new neighbours,
  -- so a reorder touches one row.
  position double precision not null,
  created_at timestamptz not null default now()
);

create index setlist_songs_setlist_position_idx on public.setlist_songs (setlist_id, position);
create index setlist_songs_song_idx on public.setlist_songs (song_id);
create index setlist_songs_user_idx on public.setlist_songs (user_id);

-- Row-level security -----------------------------------------------------------------
-- (select auth.uid()) is evaluated once per statement rather than once per row.

alter table public.songs enable row level security;
alter table public.setlists enable row level security;
alter table public.setlist_songs enable row level security;

create policy "Own songs" on public.songs
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "Own setlists" on public.setlists
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Both the setlist and the song must belong to the same user as the row itself.
create policy "Own setlist songs" on public.setlist_songs
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.setlists s
    where s.id = setlist_songs.setlist_id and s.user_id = (select auth.uid())
  )
  and exists (
    select 1 from public.songs s
    where s.id = setlist_songs.song_id and s.user_id = (select auth.uid())
  )
);

-- Signed-out visitors get nothing; signed-in users get exactly what the policies allow.
revoke all on public.songs, public.setlists, public.setlist_songs from anon;
grant select, insert, update, delete
on public.songs, public.setlists, public.setlist_songs
to authenticated;
