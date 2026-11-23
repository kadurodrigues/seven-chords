-- Archiving past setlists, and no sharing once a gig is past.
--
-- archived_at: set by the owner (their existing "Own setlists" policy covers the
-- update) to move a played setlist out of the way, into an Archived section.
alter table public.setlists add column archived_at timestamptz;

-- A setlist can only be shared while its gig is today or ahead. The app hides
-- Share for past gigs; this is the same rule where it can't be skipped. One day
-- of slack, since "today" is the database's (UTC) date, not the owner's.
drop policy "Share own setlists" on public.setlist_shares;

create policy "Share own setlists" on public.setlist_shares
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.setlists s
    where s.id = setlist_shares.setlist_id
      and s.user_id = (select auth.uid())
      and s.gig_date >= current_date - 1
  )
);
