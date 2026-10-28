-- A YouTube recording to rehearse along with, played in a small player on the song
-- screen. Empty when the song has none.
alter table public.songs
  add column youtube_url text not null default '' check (length(youtube_url) <= 300);
