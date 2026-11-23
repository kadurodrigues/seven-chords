# Experimental stems (Demucs) — status and plan

On screen these are **parts** (editor: "Parts", "Split into parts"; song ⋯ menu: "Mixer"); code, database and functions keep the name *stems*.

Summary of the instrument-separation feature for Seven Chords: concept, quality gate, what shipped, and the deferred auto-separation backend choice.

---

## Goal

Rehearse by isolating parts of an uploaded recording — for **any** role in the band (guitar, piano/keys, bass, drums, vocals, etc.). A guitarist was the first motivating example; the same mixer serves a pianist or anyone else who wants to study their part or play along without it.

- Solo a stem to study that part
- Mute your part (“band without me”) to play along
- Per-stem volume / mute / solo in a floating mixer

North-star UX: [Liland](https://github.com/sacis/Liland) (Mac app) — isolate vocals / guitar / bass / drums while listening. Architecture differs: Liland is realtime Core ML on Apple Silicon; Seven Chords is a web app with **offline stems** attached to a song.

---

## Concept decisions

| Topic | Decision |
|---|---|
| Tooling | Official [adefossez/demucs](https://github.com/adefossez/demucs), not presentation repos like pamudu123/HTDemucs |
| Model | Prefer **`htdemucs_6s`** (vocals, drums, bass, **guitar**, piano, other) so guitar isn’t buried in 4-stem `other`. Default `htdemucs` only has vocals/drums/bass/other |
| Piano stem quality | Demucs’s piano stem is often weak / bleedy; keys players may still rehearse via mute/solo on the stems that work, or fall back to `other` |
| Pitch | One shift on the **mix bus**, not per stem |
| Sync / page follow | Still driven by the original `audio_path` recording; stems are a rehearsal overlay |
| Separation compute | Not in Vite, not in a normal Vercel Function — GPU job (minutes per song) |

Liland’s dual-model guitar mask (`other` × 6s guitar share) was noted as a later quality upgrade if raw 6s guitar feels thin on some mixes.

---

## Quality gate (local Demucs)

Ran on Apple Silicon (MPS) against three rehearsal MP3s in `~/Music/demucs-tests/`:

1. Sobre as águas (ao vivo)
2. À Espreita de Ti (LIVE AT HOME)
3. Reina em Mim (Vineyard, ao vivo)

Commands used:

```bash
# Note: plain `uvx demucs` needed numpy on this machine
uvx --with numpy demucs --mp3 --mp3-bitrate 192 -n htdemucs -d mps …
uvx --with numpy demucs --mp3 --mp3-bitrate 192 -n htdemucs_6s -d mps …
```

Also installed: `ffmpeg` (Homebrew), `uv` (already present).

**Verdict: GO** — averages ~3.7/5 on solo guitar and mute-guitar play-along (the first test case). Clearest results on *Reina em Mim* and *À Espreita*; live worship with keys (*Sobre as águas*) leaves more energy in 6s `other`. Same mute/solo workflow applies to other stems.

Full write-up: `~/Music/demucs-tests/analysis/REPORT.md` (and `scores.json`, spectrograms under `analysis/specs/`).

---

## What was implemented in the app

Floating mixer for Demucs stems, split automatically on Replicate (below). Manual stem upload was removed on 2026-11-21: splitting on Replicate is the only way in.

### 1. Data & storage

- Migration: [`supabase/migrations/20261120000000_song_audio_stems.sql`](../supabase/migrations/20261120000000_song_audio_stems.sql)
  - Column `songs.audio_stems` (`jsonb`), keys: `vocals` | `drums` | `bass` | `guitar` | `piano` | `other` → storage paths
  - Validated by `public.audio_stems_ok(...)`; widened to all six 6s stems in [`20261120010000_song_audio_stems_6s.sql`](../supabase/migrations/20261120010000_song_audio_stems_6s.sql). All six are needed for the mixer to play the full song — leaving piano/other out drops keys, pads and synths even with nothing muted
- Files live in the existing private **`song-audio`** bucket:  
  `{userId}/{songId}/stem-{stem}-{uuid}.mp3`
- Helpers: [`src/lib/stems.ts`](../src/lib/stems.ts), [`src/lib/stemJobs.ts`](../src/lib/stemJobs.ts)
- Offline cache / prune includes stem paths ([`src/main.tsx`](../src/main.tsx))

### 2. Editor: Mixer section

- **Mixer** section in [`SongEditor.tsx`](../src/pages/SongEditor.tsx) (`MixerFields`), shown once the song has a recording (saved, or just chosen)
- **Split into parts** starts a Replicate job, independent of Save: a newly chosen recording is attached on its own first (the rest of the form isn't saved), then split. A song never saved yet has to be saved first
- The editor no longer offers an "Audio plays in" key picker (the `audio_transpose` column stays; the Mixer and player keep their own key controls)

### 3. Playback engine

- [`src/lib/stemMixer.ts`](../src/lib/stemMixer.ts): synced multi-stem player
- Levels via each `<audio>`'s own `volume` and `muted` (elements never pause, so mute/solo can't desync them). Not Web Audio: routed through `MediaElementSource` on iPhone, all stems but the first fell 1–2 s behind within seconds (`?debug=mixer`). iOS ignores `volume`, so on iPhone/iPad (recognised by name: WebKit there reads back a volume it ignores) the Mixer hides the faders and keeps mute/solo; volume is the phone's buttons
- Own clock: on iPhone, stems paused, seeked and restarted by code kept playing while reporting `currentTime` 0, freezing the progress bar and page following. `currentTime` is the lead stem's time once it moves past where they were started together, otherwise the mixer's clock counted from that start (`performance.now()`); with no stem time, drift sync is skipped and the mixer's clock ends the song. `syncStats.clock` says `stems` or `own`
- Start together, then leave alone (notes at the top of `stemMixer.ts`). Play starts every stem within the tap (iOS refuses a later start); a seek while playing, Reset mix, or a stem that stops on its own (a stall) does an aligned restart: pause all, seek all, wait until each has loaded (`canplay`, 4 s cap), play all at once. No corrections while playing: on iPhone the reported times are unreliable (some lag what's heard by ~0.34 s, some stay at 0), and correcting by them (speed nudges, re-seeking every ~5 s) put in-step parts out of step and stuttered. Drift is only measured (`syncStats`); the temporary `?debug=mixer` line that showed it was removed
- “Band without me” mutes the stem picked in **I play** (remembered per device, defaults to guitar)
- Always plays as recorded: the Mixer window's key control was removed on 2026-11-23 (shifting decodes every stem into memory, a poor fit for iPhone). `StemMixer` still supports `semitones` (mix-bus SoundTouch), unused by the UI

### 4. Floating mixer UI

- [`src/components/StemMixerPlayer.tsx`](../src/components/StemMixerPlayer.tsx)
- Song screen: ⋯ menu → **Mixer** ([`SongView`](../src/components/SongView.tsx) / [`SongActions`](../src/components/SongActions.tsx))
- No disclaimer text (the "Experimental · parts can bleed" note was removed on 2026-11-23)

---

## Auto-separation (Replicate) — built, needs one-time setup

**Admins only** (2026-11-23): only users in `public.app_admins` can start a split, to keep Replicate costs down. `stems-start` checks it with the service role (403 otherwise); the editor shows "Split into parts" to admins only, and others see "Parts ready" when a song has parts. Admins are added by hand in the SQL editor (`insert into public.app_admins (user_id) values ('<user id>')`); the Mixer itself stays open to everyone.

Decision (2026-11-20): **Replicate**, triggered by a button (never automatically), **20 separations per user per 24 h**, server code in **Supabase Edge Functions**. AWS (Lambda/SageMaker) and Modal were considered; Replicate is the least to run and maintain, and only `stems-start` is Replicate-specific if we ever switch.

### How it works

```text
Editor → Mixer → [Split into parts]  (owner; attaches a newly chosen recording first)
  → stems-start (edge function, checks login + ownership + daily limit + one job per song)
      inserts stem_jobs row, makes a 1-hour signed URL to the private MP3,
      creates a Replicate prediction (ryan5453/demucs, htdemucs_6s, MP3 192 kbps)
  → Replicate runs Demucs (~1–2 min), POSTs stems-webhook when completed
  → stems-webhook verifies the signature, copies the six MP3s into
      song-audio/{owner}/{song}/stem-*.mp3, replaces songs.audio_stems, job → ready
  → the app polls stem_jobs every 4 s and reloads the song when it's ready
```

- Model version is pinned in `supabase/functions/_shared/replicate.ts`. The **newest** `ryan5453/demucs` version (`ff5ad47…`) only serves 4-stem `htdemucs`; the pinned `5a7041cc…` (tag 22.04) offers `htdemucs_6s`.
- Replicate deletes API prediction outputs after ~1 hour, so the webhook copies them right away.
- Missed webhook: if a job is quiet for 4+ minutes, the app calls `stems-start` with `action: "check"`, which asks Replicate directly and finishes (or fails) the job.
- Stale stems: a job records `source_audio_path`; if the song's recording is replaced later, the editor says the stems are from an older recording.

Files: `supabase/migrations/20261121000000_stem_jobs.sql`, `supabase/functions/{stems-start,stems-webhook,_shared}`, `src/lib/stemJobs.ts`, `MixerFields` in `src/pages/SongEditor.tsx`.

### One-time setup

1. **Replicate account**: sign up at replicate.com, add billing, and set a **monthly spend limit** (Account → Billing). Create an API token (Account → API tokens).
2. **Migrations**: run `20261120010000_song_audio_stems_6s.sql` and `20261121000000_stem_jobs.sql` in the Supabase SQL Editor.
3. **Supabase CLI**: `brew install supabase/tap/supabase`, then `supabase login` and, in the repo, `supabase link --project-ref <project-ref>` (the ref is in the project URL).
4. **Secrets** — the webhook signing secret comes from Replicate:

   ```bash
   export REPLICATE_API_TOKEN=r8_...          # paste your token in your own terminal
   curl -s -H "Authorization: Bearer $REPLICATE_API_TOKEN" \
     https://api.replicate.com/v1/webhooks/default/secret   # → {"key":"whsec_..."}
   supabase secrets set REPLICATE_API_TOKEN="$REPLICATE_API_TOKEN" REPLICATE_WEBHOOK_SECRET=whsec_...
   ```

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.
5. **Deploy** (both skip the gateway's JWT check: `stems-start` checks the user's token itself, and Replicate has no Supabase token):

   ```bash
   supabase functions deploy stems-start --no-verify-jwt
   supabase functions deploy stems-webhook --no-verify-jwt
   ```

### Smoke test before relying on it

Run the model once by hand against a public or signed MP3 URL, to confirm the pinned version still runs and to see the output shape (the code accepts an object keyed by stem or an array of file URLs):

```bash
curl -s -X POST https://api.replicate.com/v1/predictions \
  -H "Authorization: Bearer $REPLICATE_API_TOKEN" -H "Content-Type: application/json" \
  -H "Prefer: wait" \
  -d '{"version":"5a7041cc9b82e5a558fea6b3d7b12dea89625e89da33f0447bd727c2d0ab9e77",
       "input":{"audio":"<mp3 url>","model":"htdemucs_6s","output_format":"mp3","mp3_bitrate":192}}'
```

Then in the app: edit a song with a recording → Parts → **Split into parts**; logs are under Supabase → Edge Functions → each function → Logs.

### Later

- Liland-style guitar mask if raw 6s guitar is thin; revisit piano/other for keys players
- "Split into parts" in the song screen's ⋯ menu (today it's in the editor)

---

## Explicitly out of scope so far

- Liland hybrid guitar mask pipeline
- Realtime browser Demucs
- Per-stem pitch or EQ
- YouTube stem separation
