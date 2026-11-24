-- A song a bandmate shared with you can go in your own setlists, like your own
-- songs. Everyone you invite to that gig can then read it, as they need it to play.
--
-- Only songs shared with you directly count, not ones you can only see because
-- they're in someone else's gig, so a song isn't passed on any further. And a gig
-- shows a song to its bandmates only while its owner can still read it: once the
-- song's owner stops sharing it with you, your gig stops showing it to them too.

-- The song is shared with the signed-in user on its own (not through a setlist).
create function public.song_shared_directly_with_me(song uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.email = public.my_email()
  );
$$;

revoke execute on function public.song_shared_directly_with_me(uuid) from public, anon;
grant execute on function public.song_shared_directly_with_me(uuid) to authenticated;

drop policy "Own setlist songs" on public.setlist_songs;
create policy "Own setlist songs" on public.setlist_songs
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.setlists s
    where s.id = setlist_songs.setlist_id and s.user_id = (select auth.uid())
  )
  and (
    exists (
      select 1 from public.songs s
      where s.id = setlist_songs.song_id and s.user_id = (select auth.uid())
    )
    or public.song_shared_directly_with_me(setlist_songs.song_id)
  )
);

-- Readable through a gig you accepted only while the gig's owner may read the song:
-- it's theirs, or shared with them directly.
create or replace function public.song_shared_with_me(song uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.setlist_songs ss
    join public.setlist_shares sh on sh.setlist_id = ss.setlist_id
    join public.setlists gig on gig.id = ss.setlist_id
    join public.songs so on so.id = ss.song_id
    where ss.song_id = song
      and sh.email = public.my_email()
      and sh.status = 'accepted'
      and (
        so.user_id = gig.user_id
        or exists (
          select 1
          from public.song_shares direct
          left join auth.users owner on owner.id = gig.user_id
          where direct.song_id = song
            and (direct.recipient_id = gig.user_id or direct.email = lower(owner.email))
        )
      )
  ) or exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.email = public.my_email()
  );
$$;
