import type { ReactNode } from "react";
import { Link } from "react-router";

import { transposeChord } from "@/lib/chords";
import { ordinalFret } from "@/lib/frets";

import { IntroBadge, SingerBadge } from "./IntroBadge";
import { indexLetter, type Song } from "@/lib/songs";

/**
 * One song in a list, the same in the library and in a setlist: the key as a chord
 * tile (how musicians scan for a song), then title and artist. `to` makes the row a
 * link; `leading` and `trailing` sit outside it, e.g. a setlist position or a menu.
 */
export function SongRow({
  song,
  to,
  leading,
  trailing,
  badge,
  note,
  singer,
  intro,
  showCapo = false,
  showArtist = true,
}: {
  song: Song | undefined;
  to?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Beside the title, e.g. "New" on a song just shared with you. */
  badge?: ReactNode;
  /** A line under the details, e.g. who shared the song. */
  note?: ReactNode;
  /** In a setlist: who sings this song at this gig. */
  singer?: string;
  /** In a setlist: the instrument that starts it alone at this gig. */
  intro?: string;
  /**
   * The capo badge: in a setlist, where it's worth knowing before the song starts.
   * In the library it's left to the song's own page.
   */
  showCapo?: boolean;
  /** False under an artist's heading, which already says it. */
  showArtist?: boolean;
}) {
  const artist = showArtist ? song?.artist : "";
  const key = song?.key ? transposeChord(song.key, song.transpose) : "";
  const body = (
    <>
      <span
        className={`flex size-12 shrink-0 items-center justify-center rounded-xl font-bold ${
          key
            ? `text-chord bg-amber-100/70 dark:bg-amber-500/10 ${key.length > 2 ? "text-base" : "text-lg"}`
            : "bg-stone-100 text-stone-400 dark:bg-stone-900"
        }`}
        title={key ? `Key of ${key}` : undefined}
      >
        {key || (song ? indexLetter(song) : "")}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-lg font-semibold">{song?.title ?? "Loading…"}</span>
          {badge}
        </span>
        {song && (artist || (showCapo && song.capo) || intro || singer) && (
          <span className="flex min-w-0 items-center gap-2">
            {artist && (
              <span className="truncate text-stone-600 dark:text-stone-400">{artist}</span>
            )}
            {showCapo && song.capo > 0 && (
              // Neutral: a setting of the song, unlike the amber who-sings and who-starts badges.
              <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                Capo {ordinalFret(song.capo)} fret
              </span>
            )}
            <IntroBadge intro={intro} short />
            <SingerBadge singer={singer} short />
          </span>
        )}
        {note && (
          <span className="block truncate text-sm text-stone-500 dark:text-stone-400">{note}</span>
        )}
      </span>
    </>
  );
  const bodyClass = "flex min-h-16 min-w-0 flex-1 items-center gap-4 rounded-xl px-2 py-2";

  return (
    <div className="-mx-2 flex items-center gap-1">
      {leading}
      {to ? (
        <Link to={to} className={`${bodyClass} hover:bg-stone-50 dark:hover:bg-stone-900`}>
          {body}
        </Link>
      ) : (
        <div className={bodyClass}>{body}</div>
      )}
      {trailing}
    </div>
  );
}
