-- The click track: a song's tempo and time signature, and where a bar starts in its
-- audio file so the click can follow the recording. A YouTube part keeps its own
-- "beat_one" (and, in a medley, its own "bpm") inside youtube_parts.

alter table public.songs
  add column bpm numeric(4, 1) check (bpm between 30 and 300),
  add column time_signature text not null default '4/4'
    check (time_signature in ('4/4', '3/4', '2/4', '6/8')),
  add column click_beat real check (click_beat >= 0);
