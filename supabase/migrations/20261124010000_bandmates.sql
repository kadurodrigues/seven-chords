-- Bandmates: people found by name and added once, so sharing a song (and later
-- inviting to a gig) is a tap instead of typing an email each time.
--
-- One row per pair: whoever asked (requester) and whoever was asked (addressee),
-- pending until the addressee accepts. Either can decline, cancel or remove it by
-- deleting the row. Sharing anything with someone who has an account makes you
-- bandmates straight away: you already know each other's email.
--
-- Finding people: search_people() matches names only and returns the name and
-- picture, never an email. Profiles become readable to the people you're connected
-- with (bandmates, requests either way, and anyone you share with or who shares
-- with you), so lists can show names instead of emails.

create table public.bandmates (
  requester_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

-- One row per pair, whichever of the two asked.
create unique index bandmates_pair_idx on public.bandmates (
  least(requester_id, addressee_id), greatest(requester_id, addressee_id)
);
create index bandmates_addressee_idx on public.bandmates (addressee_id);

-- accepted_at is the database's to set.
create function public.bandmates_set_accepted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.accepted_at := case
    when new.status <> 'accepted' then null
    when tg_op = 'UPDATE' then coalesce(old.accepted_at, now())
    else now()
  end;
  return new;
end;
$$;

create trigger bandmates_accepted_at
before insert or update on public.bandmates
for each row execute function public.bandmates_set_accepted_at();

alter table public.bandmates enable row level security;

create policy "See my bandmates" on public.bandmates
for select to authenticated
using ((select auth.uid()) in (requester_id, addressee_id));

-- Asking: always as yourself, always pending.
create policy "Ask to be bandmates" on public.bandmates
for insert to authenticated
with check (requester_id = (select auth.uid()) and status = 'pending');

-- Only the person asked can accept.
create policy "Accept a bandmate request" on public.bandmates
for update to authenticated
using (addressee_id = (select auth.uid()))
with check (addressee_id = (select auth.uid()) and status = 'accepted');

-- Declining, cancelling and removing are all a delete, by either of the two.
create policy "End a bandmate pair" on public.bandmates
for delete to authenticated
using ((select auth.uid()) in (requester_id, addressee_id));

revoke all on public.bandmates from anon, authenticated;
grant select, delete on public.bandmates to authenticated;
grant insert (requester_id, addressee_id) on public.bandmates to authenticated;
grant update (status) on public.bandmates to authenticated;

-- Who a share went to ---------------------------------------------------------------
-- The account behind a share's email, so the owner sees the bandmate's name. Set by
-- the database from confirmed emails only: an unconfirmed sign-up with someone
-- else's email mustn't be taken for them.

alter table public.setlist_shares
  add column recipient_id uuid references auth.users (id) on delete set null;
alter table public.song_shares
  add column recipient_id uuid references auth.users (id) on delete set null;

create index setlist_shares_recipient_idx on public.setlist_shares (recipient_id);
create index song_shares_recipient_idx on public.song_shares (recipient_id);

-- The account with this (confirmed) email, if there is one.
create function public.account_with_email(address text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users
  where lower(email) = lower(btrim(address)) and email_confirmed_at is not null
  limit 1;
$$;

revoke execute on function public.account_with_email(text) from public, anon, authenticated;

-- Makes two people bandmates (or accepts a pending request between them).
create function public.make_bandmates(a uuid, b uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.bandmates (requester_id, addressee_id, status)
  select a, b, 'accepted'
  where a is not null and b is not null and a <> b
  on conflict ((least(requester_id, addressee_id)), (greatest(requester_id, addressee_id)))
  do update set status = 'accepted';
$$;

revoke execute on function public.make_bandmates(uuid, uuid) from public, anon, authenticated;

-- On every new share: who it went to, and those two are bandmates from now on.
create function public.share_set_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.recipient_id := public.account_with_email(new.email);
  return new;
end;
$$;

create function public.share_make_bandmates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.make_bandmates(new.owner_id, new.recipient_id);
  return null;
end;
$$;

revoke execute on function public.share_set_recipient(), public.share_make_bandmates()
  from public, anon, authenticated;

create trigger setlist_shares_recipient
before insert on public.setlist_shares
for each row execute function public.share_set_recipient();
create trigger setlist_shares_bandmates
after insert on public.setlist_shares
for each row execute function public.share_make_bandmates();
create trigger song_shares_recipient
before insert on public.song_shares
for each row execute function public.share_set_recipient();
create trigger song_shares_bandmates
after insert on public.song_shares
for each row execute function public.share_make_bandmates();

-- Shares sent before the account existed find it once its email is confirmed.
create function public.claim_shares()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  share record;
begin
  if new.email_confirmed_at is null or new.email is null then
    return null;
  end if;
  for share in
    update public.setlist_shares set recipient_id = new.id
    where email = lower(new.email) and recipient_id is null
    returning owner_id
  loop
    perform public.make_bandmates(share.owner_id, new.id);
  end loop;
  for share in
    update public.song_shares set recipient_id = new.id
    where email = lower(new.email) and recipient_id is null
    returning owner_id
  loop
    perform public.make_bandmates(share.owner_id, new.id);
  end loop;
  return null;
end;
$$;

revoke execute on function public.claim_shares() from public, anon, authenticated;

create trigger on_auth_user_claim_shares
after insert or update of email_confirmed_at, email on auth.users
for each row execute function public.claim_shares();

-- Everything shared so far.
update public.setlist_shares set recipient_id = public.account_with_email(email);
update public.song_shares set recipient_id = public.account_with_email(email);
select public.make_bandmates(owner_id, recipient_id)
from (
  select owner_id, recipient_id from public.setlist_shares where recipient_id is not null
  union
  select owner_id, recipient_id from public.song_shares where recipient_id is not null
) shared;

-- Reading each other's profiles -------------------------------------------------------

-- Whether the signed-in user is connected to `other`: bandmates or a request either
-- way, or something shared between them in either direction.
create function public.knows(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bandmates
    where (requester_id = auth.uid() and addressee_id = other)
       or (addressee_id = auth.uid() and requester_id = other)
  ) or exists (
    select 1 from public.setlist_shares
    where (owner_id = auth.uid() and recipient_id = other)
       or (owner_id = other and recipient_id = auth.uid())
  ) or exists (
    select 1 from public.song_shares
    where (owner_id = auth.uid() and recipient_id = other)
       or (owner_id = other and recipient_id = auth.uid())
  );
$$;

revoke execute on function public.knows(uuid) from public, anon;
grant execute on function public.knows(uuid) to authenticated;

create policy "Read profiles of people I know" on public.profiles
for select to authenticated
using (public.knows(id));

-- Finding people by name: at least two letters, up to 20 people, never yourself
-- or anyone without a name. Only what a profile shows comes back.
create function public.search_people(query text)
returns table (id uuid, first_name text, last_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select '%' || replace(replace(replace(btrim(query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      as pattern
  )
  select p.id, p.first_name, p.last_name, p.avatar_url
  from public.profiles p, q
  where auth.uid() is not null
    and length(btrim(query)) >= 2
    and p.id <> auth.uid()
    and p.first_name <> ''
    and (p.first_name || ' ' || p.last_name) ilike q.pattern
  order by p.first_name, p.last_name
  limit 20;
$$;

revoke execute on function public.search_people(text) from public, anon;
grant execute on function public.search_people(text) to authenticated;

-- A bandmate's email, for sharing with them by picking their name. Only for
-- accepted bandmates: they know each other's email already.
create function public.bandmate_email(bandmate uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email) from auth.users u
  where u.id = bandmate
    and exists (
      select 1 from public.bandmates b
      where b.status = 'accepted'
        and ((b.requester_id = auth.uid() and b.addressee_id = bandmate)
          or (b.addressee_id = auth.uid() and b.requester_id = bandmate))
    );
$$;

revoke execute on function public.bandmate_email(uuid) from public, anon;
grant execute on function public.bandmate_email(uuid) to authenticated;
