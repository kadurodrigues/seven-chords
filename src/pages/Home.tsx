import { ListMusic, Music, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { NextGig } from "@/components/NextGig";
import { SongActions } from "@/components/SongActions";
import { SongRow } from "@/components/SongRow";
import { SetlistList } from "@/components/SetlistList";
import { primaryButton } from "@/components/ui";
import { useStoredState } from "@/hooks/useStoredState";
import { useSetlists } from "@/lib/setlists";
import { useLibrary, useUserId } from "@/hooks/useOwned";
import { useShares } from "@/lib/shares";
import { sharedWithMe, useSongShares } from "@/lib/songShares";
import { indexLetter, matchesSearch, useSongs, type Song } from "@/lib/songs";

type Tab = "songs" | "setlists";

export function Home() {
  const [params, setParams] = useSearchParams();
  // Setlists first: most visits are to play the next gig.
  const tab: Tab = params.get("tab") === "songs" ? "songs" : "setlists";
  const songCount = useLibrary().data?.length;
  const setlistCount = useSetlists().data?.length;
  const me = useUserId();
  // A setlist a bandmate shared that you haven't opened yet.
  const newShare = useShares().data?.some((s) => s.owner_id !== me && !s.seen_at);
  // Likewise a song shared on its own.
  const newSongShare = useSongShares().data?.some((s) => s.owner_id !== me && !s.seen_at);

  return (
    <main className="mx-auto max-w-6xl px-5 pt-6 pb-10">
      <NextGig />

      <nav className="mb-5 flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-900">
        <TabButton active={tab === "setlists"} onClick={() => setParams({}, { replace: true })}>
          <ListMusic className="size-5" aria-hidden /> Setlists
          <Count value={setlistCount} />
          {newShare && (
            <span
              className="size-2.5 rounded-full bg-amber-500"
              title="A setlist was shared with you"
            >
              <span className="sr-only">, new shared setlist</span>
            </span>
          )}
        </TabButton>
        <TabButton
          active={tab === "songs"}
          onClick={() => setParams({ tab: "songs" }, { replace: true })}
        >
          <Music className="size-5" aria-hidden /> Songs
          <Count value={songCount} />
          {newSongShare && (
            <span className="size-2.5 rounded-full bg-amber-500" title="A song was shared with you">
              <span className="sr-only">, new shared song</span>
            </span>
          )}
        </TabButton>
      </nav>

      {tab === "songs" ? <SongList /> : <SetlistList />}
    </main>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 font-semibold transition-colors ${
        active
          ? "bg-white shadow-sm dark:bg-stone-800"
          : "text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
      }`}
    >
      {children}
    </button>
  );
}

function Count({ value }: { value: number | undefined }) {
  if (!value) return null;
  return (
    <span className="font-normal text-stone-500 tabular-nums dark:text-stone-400">{value}</span>
  );
}

/** Libraries this big get letter headings, so a long list stays easy to scan. */
const LETTERS_FROM = 40;

function SongList() {
  const songs = useLibrary();
  const me = useUserId();
  const shared = sharedWithMe(useSongs().data, useSongShares().data, me);
  // Kept per device, so coming back from a song keeps the list where it was.
  const [search, setSearch] = useStoredState("songSearch", "");
  const [focused, setFocused] = useState(false);
  const visible = songs.data?.filter((song) => matchesSearch(song, search)) ?? [];
  const sharedVisible = shared.filter(({ song }) => matchesSearch(song, search));

  return (
    <section>
      <div className="mb-4 flex gap-3">
        <label
          className={`flex flex-1 items-center gap-2 rounded-lg border px-3 ${
            focused ? "border-amber-500" : "border-stone-300 dark:border-stone-700"
          }`}
        >
          <Search className="size-5 text-stone-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            // Short enough to show whole on a phone; it still matches artists too.
            placeholder="Search songs"
            aria-label="Search by title or artist"
            className="w-full bg-transparent py-2.5 outline-none"
          />
        </label>
        <Link to="/songs/new" className={primaryButton}>
          <Plus className="size-5" aria-hidden /> New song
        </Link>
      </div>

      {sharedVisible.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-1 text-sm font-bold text-stone-400">Shared with me</h2>
          <ul>
            {sharedVisible.map(({ song, share }) => (
              <li key={share.id}>
                <SongRow
                  song={song}
                  to={`/songs/${song.id}`}
                  badge={
                    !share.seen_at && (
                      <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-stone-950">
                        New
                      </span>
                    )
                  }
                  note={`From ${share.owner_name || "a bandmate"}`}
                  trailing={<SongActions song={song} place="list" canEdit={false} />}
                />
              </li>
            ))}
          </ul>
          {(songs.data?.length ?? 0) > 0 && (
            <h2 className="mt-6 mb-1 text-sm font-bold text-stone-400">My songs</h2>
          )}
        </section>
      )}

      {songs.isPending ? (
        <p className="py-16 text-center text-stone-500">Loading songs…</p>
      ) : songs.isError && !songs.data ? (
        <p className="py-16 text-center text-red-600">Couldn't load songs: {songs.error.message}</p>
      ) : songs.data?.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
          <p className="mb-2 text-lg font-semibold">Your chord book is empty</p>
          <p className="mx-auto mb-5 max-w-sm text-stone-500 dark:text-stone-400">
            Copy a song from Cifra Club, Ultimate Guitar or any chord site and paste it into a new
            song.
          </p>
          <Link to="/songs/new" className={primaryButton}>
            <Plus className="size-5" aria-hidden /> New song
          </Link>
        </div>
      ) : visible.length === 0 ? (
        sharedVisible.length === 0 && (
          <p className="py-16 text-center text-stone-500">No songs match “{search}”.</p>
        )
      ) : (
        <SongRows songs={visible} grouped={!search.trim() && visible.length >= LETTERS_FROM} />
      )}
    </section>
  );
}

function SongRows({ songs, grouped }: { songs: Song[]; grouped: boolean }) {
  const groups = new Map<string, Song[]>();
  for (const song of songs) {
    const letter = grouped ? indexLetter(song) : "";
    groups.set(letter, [...(groups.get(letter) ?? []), song]);
  }

  return (
    <div>
      {[...groups].map(([letter, group]) => (
        <section key={letter} aria-label={letter || undefined}>
          {letter && (
            <h2 className="sticky top-0 z-10 bg-white/95 pt-4 pb-1 text-sm font-bold text-stone-500 backdrop-blur dark:bg-stone-950/95">
              {letter}
            </h2>
          )}
          <ul>
            {group.map((song) => (
              <li key={song.id}>
                <SongRow
                  song={song}
                  to={`/songs/${song.id}`}
                  trailing={<SongActions song={song} place="list" />}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
