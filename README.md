# Seven Chords

A personal chord book for studying and playing songs on guitar, built for a tablet
on a music stand.

- Paste a song from any chord website; it's converted to [ChordPro](https://www.chordpro.org/)
  with each chord placed above the right syllable.
- Import a chord chart PDF (such as Planning Center's): chords keep their exact
  positions, and title, artist and key fill in from the chart's header.
- Read lyrics with chords above them and diagrams of the song's chords alongside.
- Transpose, auto-scroll, and keep the screen awake while playing.
- Group songs into setlists by gig name and date.

## Stack

Vite, React, TypeScript and Tailwind, with Supabase for storage and sign-in, deployed
on Vercel. Chord shapes come from [chords-db](https://github.com/tombatossals/chords-db).

## Setup

1. Create a Supabase project and run each file in `supabase/migrations` in the SQL Editor.
2. Sign-in is with Google. In Google Cloud, create an OAuth client (Web application)
   with `https://<project>.supabase.co/auth/v1/callback` as an authorised redirect URI,
   then enable the Google provider in Supabase (Authentication → Sign In / Providers)
   with its client ID and secret.
3. In Authentication → URL Configuration, add every address the app runs on to the
   redirect URLs (e.g. `http://localhost:5173/**` and the Vercel URL followed by `/**`).
4. Sign in once, then turn off "Allow new users to sign up" so no one else can create
   an account.
   For signing in on borrowed devices without Google, keep the Email provider enabled
   (same page as Google), with "Confirm email" on; the password itself is set from the
   app's account menu.
   To share setlists with bandmates, add each one in Authentication → Users → Add user →
   Create new user, with the email they use for Google and "Auto Confirm User" ticked
   (any password; they won't need it). Their first Google sign-in then joins that
   account, and what you share with that email shows up for them.
5. Copy `.env.example` to `.env` and fill in the project URL and publishable key.

## Deploying

Vercel builds every push to `main` (framework preset Vite, output `dist`). Set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Vercel project, and add
the Vercel address (followed by `/**`) to Supabase's redirect URLs. `vercel.json`
sends every path to the single-page app.

The app is a PWA: on the tablet, open it in the browser and add it to the home screen
to run it full screen. The service worker caches the app itself, and songs already
opened stay readable offline.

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
- `src/lib/pdfLayout.ts`, `src/lib/pdfImport.ts`: rebuilding a chord chart from a PDF
- `src/lib/shapes.ts`: finding the guitar shape for a chord symbol
- `supabase/migrations/`: tables and row-level security; `supabase/tests/` checks the policies
- `src/lib/supabase.ts`, `src/components/AuthProvider.tsx`: Supabase client and session
- `src/lib/songs.ts`, `src/lib/setlists.ts`: queries and mutations (React Query); the
  library and setlists are cached in the browser so they open offline
- `src/pages/SetlistPage.tsx`, `src/pages/SetlistPlay.tsx`: a setlist, and playing it
  song by song
- `src/pages/`: home (song list and search), song page, song editor, login
- `src/components/SongView.tsx`: the song screen: sheet, chord panel, toolbar and pedal keys
- `src/components/SongSheet.tsx`: lyrics with chords above, wrapping between words
- `src/components/ChordDiagram.tsx`: SVG chord box
- `src/hooks/`: auto-scroll, screen wake lock, theme and stored preferences

## Playing on a tablet

`npm run dev` also serves on the local network; open the "Network" URL it prints on
the tablet. Page-turner pedals work: arrow down / page down scroll most of a screen,
arrow up / page up scroll back, and space starts or pauses auto-scroll. When playing a
setlist, pressing on at the bottom of a song goes to the next one, and pressing back at
the top goes to the previous one.
