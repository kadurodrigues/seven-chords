-- Automatic stem separation: one row per "Separate stems" press. The edge functions
-- in supabase/functions (stems-start, stems-webhook) send the song's recording to
-- Replicate (Demucs htdemucs_6s), then copy the six stems into the song-audio
-- bucket and point songs.audio_stems at them.
--
-- Only those functions write here, with the service role; the app just reads its
-- own rows to show progress. Rows also count towards the per-user daily limit.

create table public.stem_jobs (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- queued: created, not yet accepted by Replicate. running: Replicate is working.
  -- saving: stems are being copied into storage. ready / error: finished.
  status text not null default 'queued'
    check (status in ('queued', 'running', 'saving', 'ready', 'error')),
  replicate_id text not null default '' check (length(replicate_id) <= 100),
  -- The recording that was separated; when the song's audio_path no longer matches,
  -- its stems are from an older recording.
  source_audio_path text not null check (length(source_audio_path) between 1 and 300),
  error text not null default '' check (length(error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create index stem_jobs_song_idx on public.stem_jobs (song_id, created_at desc);
create index stem_jobs_user_idx on public.stem_jobs (user_id, created_at desc);
create index stem_jobs_replicate_idx on public.stem_jobs (replicate_id) where replicate_id <> '';
-- At most one separation in flight per song, so a double tap can't pay twice.
create unique index stem_jobs_one_active_idx on public.stem_jobs (song_id)
  where status in ('queued', 'running', 'saving');

create trigger stem_jobs_updated_at
before update on public.stem_jobs
for each row execute function public.set_updated_at();

alter table public.stem_jobs enable row level security;

create policy "Read own stem jobs" on public.stem_jobs
for select to authenticated
using (user_id = (select auth.uid()));

revoke all on public.stem_jobs from anon, authenticated;
grant select on public.stem_jobs to authenticated;
