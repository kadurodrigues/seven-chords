-- Experimental rehearsal stems (Demucs): vocals, drums, bass, guitar as separate
-- files in the same song-audio bucket. Paths live in audio_stems; the original
-- recording in audio_path stays the sync/follow source. Missing keys mean that
-- stem isn't attached yet.

create or replace function public.audio_stems_ok(stems jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(stems) = 'object'
    and not exists (
      select 1
      from jsonb_each(stems) as e(key, value)
      where e.key not in ('vocals', 'drums', 'bass', 'guitar')
         or jsonb_typeof(e.value) <> 'string'
         or length(e.value #>> '{}') = 0
         or length(e.value #>> '{}') > 300
    );
$$;

alter table public.songs
  add column audio_stems jsonb not null default '{}'::jsonb
  check (public.audio_stems_ok(audio_stems));
