-- Which instrument starts the song alone, as a reminder in lists and on the song
-- screen. Empty when the whole band starts together.
alter table public.songs
  add column intro text not null default ''
    check (intro in ('', 'acoustic', 'electric', 'keys', 'bass', 'drums', 'vocals'));
