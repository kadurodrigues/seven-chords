-- A recording to rehearse with, attached to a song: an MP3 or M4A that the song
-- screen plays in whatever key the song is set to. Files live in the private
-- "song-audio" storage bucket at <owner id>/<song id>/<random name>; replacing a
-- recording uploads it under a new name, so devices that saved the old one for
-- offline use can tell it changed.

alter table public.songs
  add column audio_path text not null default '' check (length(audio_path) <= 300);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('song-audio', 'song-audio', false, 25 * 1024 * 1024, array['audio/mpeg', 'audio/mp4'])
on conflict (id) do nothing;

-- Owners upload only into their own folder, and only for their own songs.
create policy "Upload own song audio" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'song-audio'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.songs s
    where s.id::text = (storage.foldername(name))[2] and s.user_id = (select auth.uid())
  )
);

-- Owners see everything in their folder; that's also what lets them delete a file,
-- even one left behind by a deleted song. Bandmates hear the recording of any song
-- they can read: the songs table's own policies decide that, as this lookup runs
-- as the signed-in user.
create policy "Read audio of readable songs" on storage.objects
for select to authenticated
using (
  bucket_id = 'song-audio'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1 from public.songs s
      where s.id::text = (storage.foldername(name))[2]
        and s.user_id::text = (storage.foldername(name))[1]
    )
  )
);

-- Only the owner removes a recording, including one left from a deleted song.
create policy "Delete own song audio" on storage.objects
for delete to authenticated
using (
  bucket_id = 'song-audio'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
