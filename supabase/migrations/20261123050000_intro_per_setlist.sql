-- Which instrument starts a song alone belongs to a gig, like its singer (see
-- 20261123030000_singer_per_setlist.sql): the arrangement can change from show to
-- show. It moves from the song onto its entry in a setlist, set by the setlist's
-- owner and read by everyone it's shared with.
alter table public.setlist_songs
  add column intro text not null default ''
    check (intro in ('', 'acoustic', 'electric', 'keys', 'bass', 'drums', 'vocals'));

-- Unlike the singer, the few intros already set are kept, on the song's entries in
-- the setlists it's in, before the song's own column goes.
update public.setlist_songs ss
set intro = s.intro
from public.songs s
where s.id = ss.song_id and s.intro <> '';

alter table public.songs drop column intro;
