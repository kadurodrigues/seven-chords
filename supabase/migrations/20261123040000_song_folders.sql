-- Folders for organizing songs on the Songs tab. Private to each person: no one
-- else sees your folders or what's in them. A song can be in any number of
-- folders, and a folder can hold any song you can read (your own, or one a
-- bandmate shared with you). Deleting a folder never deletes songs.

create table public.song_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

-- One "Worship" per person, whatever the capitals.
create unique index song_folders_user_name_idx on public.song_folders (user_id, lower(btrim(name)));

create table public.song_folder_items (
  folder_id uuid not null references public.song_folders (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (folder_id, song_id)
);

create index song_folder_items_user_idx on public.song_folder_items (user_id);
create index song_folder_items_song_idx on public.song_folder_items (song_id);

alter table public.song_folders enable row level security;
alter table public.song_folder_items enable row level security;

create policy "Own song folders" on public.song_folders
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Into your own folders, and only songs you can read: the songs lookup below runs
-- with your own access, so a song not shared with you isn't found.
create policy "Own song folder items" on public.song_folder_items
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.song_folders f
    where f.id = song_folder_items.folder_id and f.user_id = (select auth.uid())
  )
  and exists (select 1 from public.songs s where s.id = song_folder_items.song_id)
);

revoke all on public.song_folders, public.song_folder_items from anon;
grant select, insert, update, delete on public.song_folders to authenticated;
grant select, insert, delete on public.song_folder_items to authenticated;
