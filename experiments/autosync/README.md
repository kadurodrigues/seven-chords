# Auto-sync experiment

Can sync marks (where each lyric line is sung in the recording) be placed
automatically instead of by hand? This measures it before anything is built in
the app.

1. **Transcribe** the song's vocals part (from "Split into parts"; the full
   recording if there are no parts) with WhisperX on Replicate, which gives a time
   for every sung word. The lyrics are passed as a hint.
2. **Line up** those words with the song's lyric lines (`align.ts`): loose word
   matching, since sung words are often misheard, and repeats allowed, since a
   chorus written once is sung several times.
3. **Score** the automatic marks against the ones placed by hand.

Nothing is written to the app: songs are only read.

## Run

From this repo folder, in your own terminal:

```sh
REPLICATE_API_TOKEN=r8_… npx -y tsx@4 experiments/autosync/run.ts "Sublime" "Lamparina"
```

It asks for your Seven Chords email and password (or set `SEVEN_CHORDS_EMAIL` and
`SEVEN_CHORDS_PASSWORD`). Pick songs that already have hand-placed marks, ideally
also parts. Each transcription costs a few cents on Replicate and is cached in
`out/`, so running again (e.g. after changing `align.ts`) is free.

Options: `AUTOSYNC_LANGUAGE` (default `pt`), `AUTOSYNC_MODEL` (default
`victor-upmeet/whisperx`).

## Output

- `out/report.md`: per song, how many hand marks got an automatic mark within
  0.5 s / 1 s / 2 s, the median error, and a line-by-line table (hand vs automatic).
- `out/<song id>.marks.json`: the automatic marks, in the app's format.
- `out/<song id>-<hash>.json`: the cached transcription.

`out/` holds your lyrics and timings, so it's ignored by git.
