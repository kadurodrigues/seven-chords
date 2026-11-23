-- Who the app's admins are. Splitting a recording into parts (stems-start, on
-- Replicate) costs money on the owner's account, so only admins can start one.
-- Sign-up is open, so this can't be left to the client: stems-start checks this
-- table with the service role before starting a split. The app reads the signed-in
-- user's own row only, to hide "Split into parts" from everyone else.
--
-- Admins are added by hand (SQL editor), never from the app:
--   insert into public.app_admins (user_id) values ('<user id>');

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

create policy "See whether I'm an admin" on public.app_admins
for select to authenticated
using (user_id = (select auth.uid()));

revoke all on public.app_admins from anon, authenticated;
grant select on public.app_admins to authenticated;
