-- Which instrument starts the song alone, as a reminder in lists and on the song
-- screen. Empty when the whole band starts together. The note says what happens
-- next, e.g. "Band joins at the chorus".
alter table public.songs
  add column intro text not null default ''
    check (intro in ('', 'acoustic', 'electric', 'keys', 'bass', 'drums', 'vocals')),
  add column intro_note text not null default '' check (length(intro_note) <= 60);
