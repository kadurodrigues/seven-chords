-- Gigs and songs are shared with bandmates only, by account, never by email.
--
-- Until now a share was addressed to an email: picking a bandmate fetched their
-- email (bandmate_email()), and anyone could be invited by typing one. Now:
--   * a share names its recipient's account (recipient_id), who must be an accepted
--     bandmate of the person sharing;
--   * the email is cleared from every share that has found its account, so no one
--     reads a bandmate's email off a share any more;
--   * the person shared with is matched by account in every rule below.
--
-- An invitation already sent by email to someone without an account yet keeps its
-- email until they sign up (claim_shares), then becomes like any other.
--
-- An older version of the app still sends an email when sharing: the trigger turns
-- it into the account (and clears it) before the bandmate rule is checked. Once the
-- new app is live, 20261129010000 drops bandmate_email().

-- Shares name an account; only the ones waiting for a sign-up keep an email. ---------

alter table public.setlist_shares alter column email drop not null;
alter table public.song_shares alter column email drop not null;

update public.setlist_shares set email = null where recipient_id is not null;
update public.song_shares set email = null where recipient_id is not null;

alter table public.setlist_shares
  add constraint setlist_shares_addressed check (recipient_id is not null or email is not null);
alter table public.song_shares
  add constraint song_shares_addressed check (recipient_id is not null or email is not null);

create unique index setlist_shares_setlist_recipient_key
  on public.setlist_shares (setlist_id, recipient_id);
create unique index song_shares_song_recipient_key
  on public.song_shares (song_id, recipient_id);

-- An email sent by an older app finds its account; once found, the email goes.
create or replace function public.share_set_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recipient_id is null and new.email is not null then
    new.recipient_id := public.account_with_email(new.email);
  end if;
  if new.recipient_id is not null then
    new.email := null;
  end if;
  return new;
end;
$$;

create or replace function public.claim_shares()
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
    update public.setlist_shares set recipient_id = new.id, email = null
    where email = lower(new.email) and recipient_id is null
    returning owner_id
  loop
    perform public.make_bandmates(share.owner_id, new.id);
  end loop;
  for share in
    update public.song_shares set recipient_id = new.id, email = null
    where email = lower(new.email) and recipient_id is null
    returning owner_id
  loop
    perform public.make_bandmates(share.owner_id, new.id);
  end loop;
  return null;
end;
$$;

-- Sharing is with an accepted bandmate. ----------------------------------------------

create function public.is_my_bandmate(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bandmates b
    where b.status = 'accepted'
      and ((b.requester_id = auth.uid() and b.addressee_id = other)
        or (b.addressee_id = auth.uid() and b.requester_id = other))
  );
$$;

revoke execute on function public.is_my_bandmate(uuid) from public, anon;
grant execute on function public.is_my_bandmate(uuid) to authenticated;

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
  and public.is_my_bandmate(recipient_id)
);

drop policy "Share own songs" on public.song_shares;
create policy "Share own songs" on public.song_shares
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.songs s
    where s.id = song_shares.song_id and s.user_id = (select auth.uid())
  )
  and public.is_my_bandmate(recipient_id)
);

-- The person shared with, by account. ------------------------------------------------

drop policy "See shares with me" on public.setlist_shares;
create policy "See shares with me" on public.setlist_shares
for select to authenticated
using (recipient_id = (select auth.uid()));

drop policy "Mark shares with me seen" on public.setlist_shares;
create policy "Mark shares with me seen" on public.setlist_shares
for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

drop policy "Leave shares with me" on public.setlist_shares;
create policy "Leave shares with me" on public.setlist_shares
for delete to authenticated
using (recipient_id = (select auth.uid()));

drop policy "See song shares with me" on public.song_shares;
create policy "See song shares with me" on public.song_shares
for select to authenticated
using (recipient_id = (select auth.uid()));

drop policy "Mark song shares with me seen" on public.song_shares;
create policy "Mark song shares with me seen" on public.song_shares
for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

drop policy "Leave song shares with me" on public.song_shares;
create policy "Leave song shares with me" on public.song_shares
for delete to authenticated
using (recipient_id = (select auth.uid()));

create or replace function public.shared_with_me(setlist uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.setlist_shares
    where setlist_id = setlist and recipient_id = auth.uid() and status = 'accepted'
  );
$$;

create or replace function public.song_shared_directly_with_me(song uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.recipient_id = auth.uid()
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
    join public.setlists gig on gig.id = ss.setlist_id
    join public.songs so on so.id = ss.song_id
    where ss.song_id = song
      and sh.recipient_id = auth.uid()
      and sh.status = 'accepted'
      and (
        so.user_id = gig.user_id
        or exists (
          select 1 from public.song_shares direct
          where direct.song_id = song and direct.recipient_id = gig.user_id
        )
      )
  ) or exists (
    select 1 from public.song_shares s
    where s.song_id = song and s.recipient_id = auth.uid()
  );
$$;

create or replace function public.setlist_share_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if old.recipient_id is distinct from auth.uid() then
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

create or replace function public.my_gig_invitations()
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
  where sh.recipient_id = auth.uid()
    and sh.status = 'pending'
    and s.gig_date >= current_date - 1
  order by s.gig_date, sh.created_at;
$$;

create or replace function public.note_gig_departure()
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
     or old.recipient_id is distinct from me then
    return null;
  end if;
  -- Gone with the setlist itself: nothing to tell.
  if not exists (select 1 from public.setlists where id = old.setlist_id) then
    return null;
  end if;
  insert into public.gig_departures (setlist_id, owner_id, user_id, person_name)
  select old.setlist_id, old.owner_id, me,
    coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), '')
  from (select 1) one
  left join public.profiles p on p.id = me;
  return null;
end;
$$;
