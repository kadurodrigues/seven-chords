# Seven Chords

A personal chord book for studying and playing songs on guitar, built for a tablet
on a music stand.

- Paste a song from any chord website; it's converted to [ChordPro](https://www.chordpro.org/)
  with each chord placed above the right syllable.
- Read lyrics with chords above them and diagrams of the song's chords alongside.
- Transpose, auto-scroll, and keep the screen awake while playing.
- Group songs into setlists by gig name and date.

## Stack

Vite, React, TypeScript and Tailwind, with Supabase for storage and sign-in, deployed
on Vercel. Chord shapes come from [chords-db](https://github.com/tombatossals/chords-db).

## Development

```sh
npm install
npm run dev     # start the dev server
npm test        # run the unit tests
```

## Code map

- `src/lib/chords.ts`: recognising, parsing and transposing chord symbols
- `src/lib/importer.ts`: converting pasted "chords above lyrics" text to ChordPro
- `src/lib/chordpro.ts`: parsing ChordPro into lines for display
- `src/lib/shapes.ts`: finding the guitar shape for a chord symbol
