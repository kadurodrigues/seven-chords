-- Songs keep their YouTube video(s) in youtube_parts only (see
-- 20261126000000_song_youtube_parts.sql). Any song still with just the old single
-- link gets it as its one part, then the old column goes.
--
-- Run after the app that no longer reads or writes youtube_url is live.

update public.songs
set youtube_parts = jsonb_build_array(
  jsonb_build_object('url', youtube_url, 'start', null, 'end', null, 'name', '')
)
where youtube_url <> '' and youtube_parts = '[]'::jsonb;

alter table public.songs drop column youtube_url;
