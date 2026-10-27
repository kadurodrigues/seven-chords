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

## Setup

1. Create a Supabase project and run each file in `supabase/migrations` in the SQL Editor.
2. In Authentication, add your user (with "Auto Confirm User"), then turn off
   "Allow new users to sign up" so no one else can create an account.
3. Copy `.env.example` to `.env` and fill in the project URL and publishable key.

## Development

```sh
npm install
npm run dev     # start the dev server
npm test        # unit tests, plus the database's row-level security policies (PGlite)
```

## Code map

- `src/lib/chords.ts`: recognising, parsing and transposing chord symbols
- `src/lib/importer.ts`: converting pasted "chords above lyrics" text to ChordPro
- `src/lib/chordpro.ts`: parsing ChordPro into lines for display
- `src/lib/shapes.ts`: finding the guitar shape for a chord symbol
- `supabase/migrations/`: tables and row-level security; `supabase/tests/` checks the policies
- `src/lib/supabase.ts`, `src/components/AuthProvider.tsx`: Supabase client and session
- `src/pages/SongView.tsx`: the song screen: sheet, chord panel, toolbar and pedal keys
- `src/components/SongSheet.tsx`: lyrics with chords above, wrapping between words
- `src/components/ChordDiagram.tsx`: SVG chord box
- `src/hooks/`: auto-scroll, screen wake lock, theme and stored preferences

## Playing on a tablet

`npm run dev` also serves on the local network; open the "Network" URL it prints on
the tablet. Page-turner pedals work: arrow down / page down scroll most of a screen,
arrow up / page up scroll back, and space starts or pauses auto-scroll.
