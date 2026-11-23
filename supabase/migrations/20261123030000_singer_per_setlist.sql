-- Who sings a song belongs to a gig, not to the song: the same song can have a
-- different lead at each show. So the singer moves from the song onto its entry in
-- a setlist, set by the setlist's owner (the existing "Own setlist songs" policy
-- covers the update) and read by everyone it's shared with.
--
-- Starting fresh, by the owner's choice: singers set on songs are dropped, not
-- copied into setlists.
alter table public.setlist_songs
  add column singer text not null default '' check (length(singer) <= 100);

alter table public.songs drop column singer;
