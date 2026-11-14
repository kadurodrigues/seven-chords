-- Marks that sync the song's page to its recording: a list of {"t": seconds,
-- "line": line index}, each saying which line of the song starts at that point in
-- the audio. Set by the owner on the song screen; the page scrolls along with the
-- audio from mark to mark. Cleared when the recording is replaced.
alter table public.songs
  add column audio_sync jsonb not null default '[]'::jsonb
  check (jsonb_typeof(audio_sync) = 'array' and jsonb_array_length(audio_sync) <= 500);
