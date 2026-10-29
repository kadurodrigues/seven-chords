-- Sign-ups are invite-only: a new account, with a password or with Google, is only
-- created for an email that has had a setlist shared with it. Supabase calls this
-- before creating any user, once it's switched on in Authentication -> Hooks
-- ("Before User Created", Postgres function public.hook_invite_only_signup).
-- Existing accounts aren't affected: the hook only runs for new ones.

create function public.hook_invite_only_signup(event jsonb)
returns jsonb
language plpgsql
stable
-- Runs as its owner, so it can see every invite without opening setlist_shares
-- to the auth service.
security definer
set search_path = ''
as $$
declare
  new_email text := lower(btrim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if new_email <> '' and exists (
    select 1 from public.setlist_shares s where s.email = new_email
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'This email hasn''t been invited to Seven Chords yet. Ask the bandmate who shares setlists with you to share one with this email.'
    )
  );
end;
$$;

-- Only the auth service calls it; it would otherwise tell anyone who's invited.
revoke execute on function public.hook_invite_only_signup(jsonb) from public, anon, authenticated;
grant execute on function public.hook_invite_only_signup(jsonb) to supabase_auth_admin;
