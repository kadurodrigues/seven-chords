# Seven Chords

A personal chord book for studying and playing songs on guitar, built for a tablet
on a music stand.

- Paste a song from any chord website; it's converted to [ChordPro](https://www.chordpro.org/)
  with each chord placed above the right syllable.
- Import a chord chart PDF, from Planning Center or from a chart app that sets chords in
  an ordinary font, in one or two columns: chords keep their places over the lyrics,
  sections and band notes come along, and title, artist and key fill in from the header.
- Read lyrics with chords above them and diagrams of the song's chords alongside.
- Transpose, auto-scroll, and keep the screen awake while playing.
- Attach a recording (MP3 or M4A) to rehearse with: it plays in whatever key the song is
  set to, at its own tempo, and is saved on the device so it plays offline.
- Sync the page to the recording: tap each line as the audio reaches it, and from then
  on the page scrolls along with the audio (evenly through the song until it's marked).
- Rehearse along with a YouTube video, or a medley of several played one after another,
  each from its own start to its own end time. The page follows it like a recording.
- Rehearse with a click track: a metronome on its own, or locked to the recording or
  YouTube video. Sync finds an audio file's tempo and beat on the device (where it's
  playing, so a live band's drift is followed); a YouTube video is synced by pressing
  on a beat 1. Tempo and time signature also come from the editor or an imported PDF.
- Group songs into setlists by gig name and date, with notes, who sings each song and
  which instrument starts it; and songs into folders.
- Play with bandmates: find them by name and add them, then invite them to a gig (they accept or decline,
  warned when they're already playing elsewhere that day) or share a single song. A bell
  in the header brings invitations, bandmate requests and newly shared songs.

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
4. Anyone with the app's address can sign up, with Google or with an email and password,
   and gives their first and last name. Each account sees only its own songs and setlists
   and what bandmates share with it.
   - Keep the Email provider enabled (same page as Google), with "Confirm email" on, and
     "Allow new users to sign up" on (Authentication → Sign In / Providers).
   - Supabase's own email sender only reaches the project's team, so set up custom SMTP
     (Authentication → Emails → SMTP settings). With Gmail: turn on 2-Step Verification
     on the Google account, create an app password, and use host `smtp.gmail.com`,
     port `465`, the Gmail address as username and sender, and the app password.
   - Paste `supabase/templates/confirm-signup.html` and `reset-password.html` into the
     "Confirm signup" and "Reset password" templates (subjects are in each file). Their
     links go to `/auth/confirm`, which works on whichever device opens the email.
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
- `src/lib/pdfLayout.ts`, `src/lib/pdfProportional.ts`, `src/lib/pdfImport.ts`: rebuilding
  a chord chart from a PDF, fixed-width or in an ordinary font
- `src/lib/shapes.ts`: finding the guitar shape for a chord symbol
- `src/lib/audioSync.ts`, `src/hooks/useAudioFollow.ts`: where the audio is on the page,
  and scrolling along with it
- `supabase/migrations/`: tables and row-level security; `supabase/tests/` checks the policies
- `src/lib/supabase.ts`, `src/components/AuthProvider.tsx`: Supabase client and session
- `src/lib/songs.ts`, `src/lib/setlists.ts`: queries and mutations (React Query); the
  library and setlists are cached in the browser so they open offline
- `src/lib/youtube.ts`, `src/lib/medley.ts`: the YouTube player, playing a medley's videos
  on one timeline, and checking them in the editor
- `src/lib/click.ts`, `src/components/ClickTrack.tsx`: the click track's beat, its Web
  Audio scheduler and its card; `src/lib/tempo.ts`: finding a recording's tempo and beat
- `src/lib/profiles.ts`, `src/lib/bandmates.ts`, `src/lib/invitations.ts`,
  `src/lib/shares.ts`, `src/lib/songShares.ts`: names, bandmates, gig invitations and
  sharing; `src/components/Notifications.tsx` is the bell
- `src/pages/SetlistPage.tsx`, `src/pages/SetlistPlay.tsx`: a setlist, and playing it
  song by song
- `src/pages/`: home (setlists, song list and search), song page, song editor, login,
  profile and bandmates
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
