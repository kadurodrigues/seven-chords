-- Notes on a setlist ("Soundcheck 6pm, bring the capo"), written by the owner and
-- read by everyone it's shared with: the existing setlist policies already cover
-- both. Empty when there are none.
alter table public.setlists
  add column notes text not null default '' check (length(notes) <= 2000);
