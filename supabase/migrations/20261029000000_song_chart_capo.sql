-- The capo a song's chords are written for. Charts are typed in the shapes you play,
-- like on chord sites, so a chart for capo 4 reads C, Em7, D for a song in B.
-- `capo` stays where the capo is today, chosen on the song screen; the chords shown
-- move by chart_capo - capo, so a different capo still sounds the same.
alter table public.songs
  add column chart_capo smallint not null default 0 check (chart_capo between 0 and 12);

-- Until now the editor's capo was both, and charts were typed in shapes.
update public.songs set chart_capo = capo;
