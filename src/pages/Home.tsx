import { ListMusic, LogOut, Music, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { useAuth } from "@/components/AuthProvider";
import { iconButton, primaryButton } from "@/components/ui";
import { useStoredState } from "@/hooks/useStoredState";
import { transposeChord } from "@/lib/chords";
import { matchesSearch, useSongs } from "@/lib/songs";

type Tab = "songs" | "setlists";

export function Home() {
  const { profile, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "setlists" ? "setlists" : "songs";

  return (
    <main className="mx-auto max-w-3xl px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10">
      <header className="mb-6 flex items-center gap-3">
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

      <nav className="mb-5 flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-900">
        <TabButton active={tab === "songs"} onClick={() => setParams({}, { replace: true })}>
          <Music className="size-5" aria-hidden /> Songs
        </TabButton>
        <TabButton
          active={tab === "setlists"}
          onClick={() => setParams({ tab: "setlists" }, { replace: true })}
        >
          <ListMusic className="size-5" aria-hidden /> Setlists
        </TabButton>
      </nav>

      {tab === "songs" ? (
        <SongList />
      ) : (
        <p className="py-16 text-center text-stone-500">Setlists are coming next.</p>
      )}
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
        <div className="py-16 text-center text-stone-500">
          <p className="mb-2 text-lg">No songs yet.</p>
          <p>Copy a song from any chord site and paste it into a new song.</p>
        </div>
      ) : visible.length === 0 ? (
        <p className="py-16 text-center text-stone-500">No songs match “{search}”.</p>
      ) : (
        <ul className="divide-y divide-stone-200 dark:divide-stone-800">
          {visible.map((song) => (
            <li key={song.id}>
              <Link
                to={`/songs/${song.id}`}
                className="flex items-center gap-3 px-1 py-3.5 hover:bg-stone-50 dark:hover:bg-stone-900"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{song.title}</div>
                  {song.artist && (
                    <div className="truncate text-stone-500 dark:text-stone-400">{song.artist}</div>
                  )}
                </div>
                {song.key && (
                  <span className="text-chord shrink-0 font-bold">
                    {transposeChord(song.key, song.transpose)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
