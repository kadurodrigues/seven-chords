# Experimental stems (Demucs) — status and plan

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

Experimental floating mixer with **manual stem upload**. No auto-Demucs yet.

### 1. Data & storage

- Migration: [`supabase/migrations/20261120000000_song_audio_stems.sql`](../supabase/migrations/20261120000000_song_audio_stems.sql)
  - Column `songs.audio_stems` (`jsonb`), keys: `vocals` | `drums` | `bass` | `guitar` | `piano` | `other` → storage paths
  - Validated by `public.audio_stems_ok(...)`; widened to all six 6s stems in [`20261120010000_song_audio_stems_6s.sql`](../supabase/migrations/20261120010000_song_audio_stems_6s.sql). All six are needed for the mixer to play the full song — leaving piano/other out drops keys, pads and synths even with nothing muted
- Files live in the existing private **`song-audio`** bucket:  
  `{userId}/{songId}/stem-{stem}-{uuid}.mp3`
- Helpers: [`src/lib/stems.ts`](../src/lib/stems.ts), [`uploadSongStem`](../src/lib/audio.ts), [`useSetSongStems`](../src/lib/songs.ts)
- Offline cache / prune includes stem paths ([`src/main.tsx`](../src/main.tsx))

### 2. Editor upload UI

- On an **existing** song only (needs a song id): **Stems (experimental)** under the Audio field in [`SongEditor.tsx`](../src/pages/SongEditor.tsx)
- Per-stem Choose / Replace / Remove
- **Add several** (⌘-click multi-select) or drag-and-drop; Demucs default filenames (`vocals.mp3`, `drums.mp3`, `bass.mp3`, `guitar.mp3`, `piano.mp3`, `other.mp3`)
- Uploads save immediately (not deferred to “Save song”)

### 3. Playback engine

- [`src/lib/stemMixer.ts`](../src/lib/stemMixer.ts): synced multi-stem player
- Mute/solo via **Web Audio GainNodes** (elements keep advancing — fixed mute/unmute desync)
- Periodic drift sync with a 60 ms tolerance; only stems past it are re-seeked (each seek is an audible dropout), and mute/solo no longer forces a seek on every stem
- “Band without me” mutes the stem picked in **I play** (remembered per device, defaults to guitar)
- Mix-bus pitch via SoundTouch when semitones ≠ 0

### 4. Floating mixer UI

- [`src/components/StemMixerPlayer.tsx`](../src/components/StemMixerPlayer.tsx)
- Song screen: ⋯ menu → **Stems** ([`SongView`](../src/components/SongView.tsx) / [`SongActions`](../src/components/SongActions.tsx))
- Bleed disclaimer in the UI

### How to try (manual path)

1. Run both `audio_stems` migrations in Supabase (if not already)
2. Save a song, then Edit → upload `htdemucs_6s` stems
3. Open the song → ⋯ → **Stems**

---

## Auto-separation — backend plan (not built; decide later)

Demucs cannot run in the SPA or a short serverless request. Auto-separation needs an async GPU worker plus job state on the song.

### Option A — Replicate (recommended default for “no GPU box”)

```text
Owner attaches MP3 (existing audio_path)
  → Edge Function (or small API) creates Replicate prediction (htdemucs_6s)
  → song.audio_stems_status = queued | running
  → poll or webhook when done
  → download vocals/drums/bass/guitar
  → upload into song-audio, set audio_stems
  → status = ready | error
```

- Pros: no machine to keep online; fits tablet use anywhere  
- Cons: per-song cost; API token must stay server-side (Supabase Edge Function — this app is SPA-only on Vercel today)  
- UI: “Separate stems” on editor/song; progress; reuse current mixer when ready  

### Option B — Local Mac worker

```text
App enqueues a job (e.g. row in Supabase)
  → script on your Mac polls jobs
  → uvx demucs -n htdemucs_6s …
  → uploads stems, updates audio_stems
```

- Pros: free; same quality as the quality gate  
- Cons: only while that Mac is on and the worker is running  

### Option C — Self-hosted GPU (RunPod / Modal / etc.)

Same job flow as A, your container runs Demucs.

- Pros: control, potentially cheaper at volume  
- Cons: more ops; overkill until needed  

### Shared product pieces (any option)

- Job fields on `songs` (status, error, optional external job id)
- Owner-only “Separate” action; don’t block song save
- Idempotent replace of existing stems
- Honesty in UI about bleed and wait time (~1–2+ min / song)
- Optional later: Liland-style guitar mask if raw 6s guitar is thin; revisit piano/other handling if keys players need a stronger stem

---

## Explicitly out of scope so far

- Auto Demucs / Replicate / local worker (this doc’s “decide later”)
- Liland hybrid guitar mask pipeline
- Realtime browser Demucs
- Per-stem pitch or EQ
- YouTube stem separation

---

## Open decision

**Pick A, B, or C** when ready to implement auto-separation; the mixer and manual upload path already consume whatever stems land in `audio_stems`.
