import { ListMusic, LogOut, Music, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { useAuth } from "@/components/AuthProvider";
import { NextGig } from "@/components/NextGig";
import { SetlistList } from "@/components/SetlistList";
import { iconButton, primaryButton } from "@/components/ui";
import { useStoredState } from "@/hooks/useStoredState";
import { transposeChord } from "@/lib/chords";
import { useSetlists } from "@/lib/setlists";
import { indexLetter, matchesSearch, useSongs, type Song } from "@/lib/songs";

type Tab = "songs" | "setlists";

export function Home() {
  const { profile, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "setlists" ? "setlists" : "songs";
  const songCount = useSongs().data?.length;
  const setlistCount = useSetlists().data?.length;

  return (
    <main className="mx-auto max-w-3xl px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10">
      <header className="mb-8 flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-9" />
        <h1 className="flex-1 text-2xl font-bold">Seven Chords</h1>
        {profile?.avatarUrl && (
          <img
            src={profile.avatarUrl}
            alt={profile.name ?? ""}
            title={profile.name ?? profile.email ?? ""}
            className="size-8 rounded-full"
            referrerPolicy="no-referrer"
          />
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className={iconButton}
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-5" aria-hidden />
        </button>
      </header>

      <NextGig />

      <nav className="mb-5 flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-900">
        <TabButton active={tab === "songs"} onClick={() => setParams({}, { replace: true })}>
          <Music className="size-5" aria-hidden /> Songs
          <Count value={songCount} />
        </TabButton>
        <TabButton
          active={tab === "setlists"}
          onClick={() => setParams({ tab: "setlists" }, { replace: true })}
        >
          <ListMusic className="size-5" aria-hidden /> Setlists
          <Count value={setlistCount} />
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
  return <span className="font-normal text-stone-400 tabular-nums">{value}</span>;
}

/** Libraries this big get letter headings, so a long list stays easy to scan. */
const LETTERS_FROM = 40;

function SongList() {
  const songs = useSongs();
  // Kept per device, so coming back from a song keeps the list where it was.
  const [search, setSearch] = useStoredState("songSearch", "");
  const [focused, setFocused] = useState(false);
  const visible = songs.data?.filter((song) => matchesSearch(song, search)) ?? [];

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
            placeholder="Search title or artist"
            className="w-full bg-transparent py-2.5 outline-none"
          />
        </label>
        <Link to="/songs/new" className={primaryButton}>
          <Plus className="size-5" aria-hidden /> New song
        </Link>
      </div>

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
        <p className="py-16 text-center text-stone-500">No songs match “{search}”.</p>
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
            <h2 className="sticky top-0 z-10 bg-white/95 pt-4 pb-1 text-sm font-bold text-stone-400 backdrop-blur dark:bg-stone-950/95">
              {letter}
            </h2>
          )}
          <ul>
            {group.map((song) => {
              const key = song.key && transposeChord(song.key, song.transpose);
              return (
                <li key={song.id}>
                  <Link
                    to={`/songs/${song.id}`}
                    className="-mx-2 flex min-h-16 items-center gap-4 rounded-xl px-2 py-2 hover:bg-stone-50 dark:hover:bg-stone-900"
                  >
                    {/* The key, as a chord tile: how musicians scan for a song. */}
                    <span
                      className={`flex size-12 shrink-0 items-center justify-center rounded-xl font-bold ${
                        key
                          ? `text-chord bg-amber-100/70 dark:bg-amber-500/10 ${key.length > 2 ? "text-base" : "text-lg"}`
                          : "bg-stone-100 text-stone-400 dark:bg-stone-900"
                      }`}
                      title={key ? `Key of ${key}` : undefined}
                    >
                      {key || indexLetter(song)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-lg font-semibold">{song.title}</span>
                      {song.artist && (
                        <span className="block truncate text-stone-500 dark:text-stone-400">
                          {song.artist}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
