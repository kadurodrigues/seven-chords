-- Setlists are shared by invitation now: the person invited accepts or declines the
-- gig (e.g. when they're already playing elsewhere that day). Until they accept they
-- see only the gig's name, its date and who invited them (my_gig_invitations); the
-- setlist and its songs open once they've accepted. Declining hides it from them;
-- the owner sees who declined.
--
-- Everyone already sharing a setlist keeps it: existing shares count as accepted.
--
-- gig_members() lists who's playing a gig (the owner and everyone who accepted),
-- with their names and pictures, for the setlist page.

alter table public.setlist_shares
  add column status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  add column responded_at timestamptz;

update public.setlist_shares
set status = 'accepted', responded_at = coalesce(seen_at, created_at);

-- Only an accepted invitation opens the setlist and its songs.
create or replace function public.shared_with_me(setlist uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.setlist_shares
    where setlist_id = setlist and email = public.my_email() and status = 'accepted'
  );
$$;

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
    where ss.song_id = song and sh.email = public.my_email() and sh.status = 'accepted'
  ) or exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.email = public.my_email()
  );
$$;

-- Answering is the invited person's alone (the owner's policy covers updates to
-- their shares too), it's never undone back to pending, and it's dated.
create function public.setlist_share_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if old.email <> public.my_email() then
      raise exception 'Only the person invited can accept or decline';
    end if;
    if new.status = 'pending' then
      raise exception 'An answered invitation can''t go back to pending';
    end if;
    new.responded_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.setlist_share_answer() from public, anon, authenticated;

create trigger setlist_shares_answer
before update on public.setlist_shares
for each row execute function public.setlist_share_answer();

grant update (seen_at, status) on public.setlist_shares to authenticated;

-- The signed-in user's open invitations, with what they need to decide: the gig's
-- name and date and who invited them. Gigs already past don't ask any more.
create function public.my_gig_invitations()
returns table (
  share_id uuid,
  setlist_id uuid,
  name text,
  gig_date date,
  owner_id uuid,
  owner_name text,
  owner_avatar text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    sh.id,
    s.id,
    s.name,
    s.gig_date,
    s.user_id,
    coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), sh.owner_name),
    coalesce(p.avatar_url, ''),
    sh.created_at
  from public.setlist_shares sh
  join public.setlists s on s.id = sh.setlist_id
  left join public.profiles p on p.id = s.user_id
  where sh.email = public.my_email()
    and sh.status = 'pending'
    and s.gig_date >= current_date - 1
  order by s.gig_date, sh.created_at;
$$;

revoke execute on function public.my_gig_invitations() from public, anon;
grant execute on function public.my_gig_invitations() to authenticated;

-- Who's playing a gig: the owner first, then everyone who accepted. Only for the
-- owner and those who accepted.
create function public.gig_members(setlist uuid)
returns table (
  user_id uuid,
  first_name text,
  last_name text,
  avatar_url text,
  is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with gig as (
    select s.id, s.user_id from public.setlists s
    where s.id = setlist
      and (s.user_id = auth.uid() or public.shared_with_me(s.id))
  )
  select * from (
    select p.id, p.first_name, p.last_name, p.avatar_url, true
    from gig join public.profiles p on p.id = gig.user_id
    union all
    select p.id, p.first_name, p.last_name, p.avatar_url, false
    from gig
    join public.setlist_shares sh on sh.setlist_id = gig.id and sh.status = 'accepted'
    join public.profiles p on p.id = sh.recipient_id
    where sh.recipient_id <> gig.user_id
  ) members (user_id, first_name, last_name, avatar_url, is_owner)
  order by is_owner desc;
$$;

revoke execute on function public.gig_members(uuid) from public, anon;
grant execute on function public.gig_members(uuid) to authenticated;
