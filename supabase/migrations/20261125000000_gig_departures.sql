-- When a bandmate who accepted a gig leaves it, its owner hears about it: a note
-- in the bell ("Fred left Rock Gig") until they dismiss it. Only leaving counts:
-- not the owner taking someone off, nor someone leaving an invitation they never
-- accepted.
--
-- The notes are written by the database alone (a trigger on setlist_shares); the
-- owner reads them with my_gig_departures() and dismisses them by deleting.

create table public.gig_departures (
  id uuid primary key default gen_random_uuid(),
  setlist_id uuid not null references public.setlists (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  -- Their name when they left, in case the profile can't be read any more.
  person_name text not null default '',
  created_at timestamptz not null default now()
);

create index gig_departures_owner_idx on public.gig_departures (owner_id);
create index gig_departures_setlist_idx on public.gig_departures (setlist_id);

alter table public.gig_departures enable row level security;

create policy "See who left my gigs" on public.gig_departures
for select to authenticated
using (owner_id = (select auth.uid()));

create policy "Dismiss who left my gigs" on public.gig_departures
for delete to authenticated
using (owner_id = (select auth.uid()));

revoke all on public.gig_departures from anon, authenticated;
grant select, delete on public.gig_departures to authenticated;

create function public.note_gig_departure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  -- Leaving is the invited person deleting their own accepted invitation.
  if old.status <> 'accepted' or me is null or me = old.owner_id
     or old.email <> public.my_email() then
    return null;
  end if;
  -- Gone with the setlist itself: nothing to tell.
  if not exists (select 1 from public.setlists where id = old.setlist_id) then
    return null;
  end if;
  insert into public.gig_departures (setlist_id, owner_id, user_id, person_name)
  select old.setlist_id, old.owner_id, me,
    coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), split_part(old.email, '@', 1))
  from (select 1) one
  left join public.profiles p on p.id = me;
  return null;
end;
$$;

revoke execute on function public.note_gig_departure() from public, anon, authenticated;

create trigger setlist_shares_departure
after delete on public.setlist_shares
for each row execute function public.note_gig_departure();

-- The signed-in owner's notes, newest first, with the gig's name and date and the
-- person's current name and picture.
create function public.my_gig_departures()
returns table (
  id uuid,
  setlist_id uuid,
  name text,
  gig_date date,
  user_id uuid,
  person_name text,
  person_avatar text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    d.id,
    s.id,
    s.name,
    s.gig_date,
    d.user_id,
    coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), d.person_name),
    coalesce(p.avatar_url, ''),
    d.created_at
  from public.gig_departures d
  join public.setlists s on s.id = d.setlist_id
  left join public.profiles p on p.id = d.user_id
  where d.owner_id = auth.uid()
  order by d.created_at desc;
$$;

revoke execute on function public.my_gig_departures() from public, anon;
grant execute on function public.my_gig_departures() to authenticated;
