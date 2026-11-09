-- Who leads the singing on a song, shown with a mic in song lists and on the song
-- screen. Empty when it isn't set.
alter table public.songs
  add column singer text not null default '' check (length(singer) <= 100);
