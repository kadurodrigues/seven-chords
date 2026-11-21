import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useMatch } from "react-router";

import { useUserId } from "@/hooks/useOwned";
import { useSetlists } from "@/lib/setlists";
import { useShares } from "@/lib/shares";
import { useSongShares } from "@/lib/songShares";
import { useSongs } from "@/lib/songs";

const KEY = "seven-chords:announced-shares";

/** Also kept in memory, for when the browser blocks storage. */
const announcedHere = new Set<string>();

function announced(): string[] {
  try {
    return [...announcedHere, ...(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[])];
  } catch {
    return [...announcedHere];
  }
}

function remember(id: string) {
  announcedHere.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...announced(), id].slice(-50)));
  } catch {
    // Without storage it may be announced again next time; no harm.
  }
}

/**
 * "Ana shared Rise Up with you", once per new share on each device: a setlist, or a
 * song shared on its own. It waits while a song is open, so it never covers the
 * chords mid-song.
 */
export function SharedNotice() {
  const me = useUserId();
  const shares = useShares();
  const setlists = useSetlists();
  const songShares = useSongShares();
  const songs = useSongs();
  const onSong = useMatch("/songs/:id");
  const onPlay = useMatch("/setlists/:id/play/:number");
  const [shown, setShown] = useState<string | null>(null);

  // New shares with you whose setlist or song has loaded. Song shares are kept
  // apart from setlist shares in what's been announced by a "song:" prefix.
  const news: { key: string; from: string; name: string; to: string }[] = [
    ...(shares.data ?? []).flatMap((s) => {
      const setlist = setlists.data?.find((l) => l.id === s.setlist_id);
      return s.owner_id !== me && !s.seen_at && setlist
        ? [{ key: s.id, from: s.owner_name, name: setlist.name, to: `/setlists/${setlist.id}` }]
        : [];
    }),
    ...(songShares.data ?? []).flatMap((s) => {
      const song = songs.data?.find((x) => x.id === s.song_id);
      return s.owner_id !== me && !s.seen_at && song
        ? [{ key: `song:${s.id}`, from: s.owner_name, name: song.title, to: `/songs/${song.id}` }]
        : [];
    }),
  ];

  // The next share to announce: not announced on this device yet.
  const next = news.find((n) => n.key !== shown && !announced().includes(n.key));
  if (next && !shown && !onSong && !onPlay) setShown(next.key);

  // Remembered as soon as it shows, so it isn't announced again.
  useEffect(() => {
    if (shown) remember(shown);
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [shown]);

  const item = news.find((n) => n.key === shown);
  if (!shown || !item) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 top-[calc(var(--header-offset,0px)+0.75rem)] z-[60] mx-auto flex w-fit max-w-md items-center gap-3 rounded-2xl bg-stone-900 py-2 pr-2 pl-4 text-white shadow-xl dark:bg-stone-100 dark:text-stone-900"
    >
      <span className="min-w-0">
        {item.from || "A bandmate"} shared <strong>{item.name}</strong> with you
      </span>
      <Link
        to={item.to}
        onClick={() => setShown(null)}
        className="shrink-0 rounded-full bg-amber-500 px-3 py-1.5 text-sm font-semibold text-stone-950 hover:bg-amber-400"
      >
        Open
      </Link>
      <button
        type="button"
        onClick={() => setShown(null)}
        className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-white/10 dark:hover:bg-black/10"
        aria-label="Dismiss"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
