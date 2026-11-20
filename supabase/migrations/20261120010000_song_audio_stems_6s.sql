-- Accept all six htdemucs_6s stems. Piano and other were left out at first, which
-- meant the mixer never played the full song (keys, pads and synths went missing,
-- even with nothing muted). Only widens the allowed keys, so existing rows stay valid.

create or replace function public.audio_stems_ok(stems jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(stems) = 'object'
    and not exists (
      select 1
      from jsonb_each(stems) as e(key, value)
      where e.key not in ('vocals', 'drums', 'bass', 'guitar', 'piano', 'other')
         or jsonb_typeof(e.value) <> 'string'
         or length(e.value #>> '{}') = 0
         or length(e.value #>> '{}') > 300
    );
$$;
