-- The key a song's audio plays in, as half steps from the key it was recorded in.
-- Chosen with the upload in the editor; the player starts there, and each person
-- can still move it on their own device.
alter table public.songs
  add column audio_transpose smallint not null default 0 check (audio_transpose between -6 and 6);
