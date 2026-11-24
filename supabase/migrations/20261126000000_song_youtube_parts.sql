-- Medleys: a song's YouTube recording can be several videos played one after
-- another, each from a start time to an end time (seconds), with an optional name:
--   [{"url": "https://youtu.be/…", "start": null, "end": 272, "name": "Wonderwall"}, …]
-- A null start plays from the link's own start (its ?t=, else the beginning); a null
-- end plays to the end of the video, which only the last part may do.
--
-- Empty means the song's single youtube_url, as before. The app keeps writing the
-- first part's link to youtube_url too, so an older version of the app on another
-- device still plays that video.

alter table public.songs
  add column youtube_parts jsonb not null default '[]'::jsonb
    check (
      jsonb_typeof(youtube_parts) = 'array'
      and jsonb_array_length(youtube_parts) <= 10
      and pg_column_size(youtube_parts) <= 8000
    );
