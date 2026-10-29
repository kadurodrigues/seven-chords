import { Check, Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useLibrary } from "@/hooks/useOwned";
import { matchesSearch } from "@/lib/songs";

import { iconButton, primaryButton } from "./ui";

/** A full-screen list of the library for picking songs to add to a setlist. */
export function SongPicker({
  alreadyIn,
  onAdd,
  onClose,
  busy,
}: {
  /** Songs already in the setlist; they can still be picked again, e.g. for a reprise. */
  alreadyIn: Set<string>;
  onAdd: (songIds: string[]) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const songs = useLibrary();
  const [search, setSearch] = useState("");
  // In the order they were ticked, which is the order they're added in.
  const [picked, setPicked] = useState<string[]>([]);
  const visible = songs.data?.filter((song) => matchesSearch(song, search)) ?? [];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggle = (id: string) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((p) => p !== id) : [...current, id],
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add songs"
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-6"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white sm:rounded-2xl dark:bg-stone-900">
        <header className="flex items-center gap-2 border-b border-stone-200 p-4 dark:border-stone-800">
          <h2 className="flex-1 text-xl font-bold">Add songs</h2>
          <button type="button" onClick={onClose} className={iconButton} aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </header>

        <label className="mx-4 mt-4 flex items-center gap-2 rounded-lg border border-stone-300 px-3 focus-within:border-amber-500 dark:border-stone-700">
          <Search className="size-5 text-stone-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or artist"
            className="w-full bg-transparent py-2.5 outline-none"
            autoFocus
          />
        </label>

        <ul className="mt-2 flex-1 divide-y divide-stone-200 overflow-y-auto px-4 dark:divide-stone-800">
          {songs.data?.length === 0 && (
            <li className="py-10 text-center text-stone-500">Your library is empty.</li>
          )}
          {visible.map((song) => {
            const order = picked.indexOf(song.id);
            return (
              <li key={song.id}>
                <button
                  type="button"
                  onClick={() => toggle(song.id)}
                  aria-pressed={order >= 0}
                  className="flex w-full items-center gap-3 py-3 text-left"
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                      order >= 0
                        ? "border-amber-500 bg-amber-500 text-stone-950"
                        : "border-stone-300 dark:border-stone-600"
                    }`}
                  >
                    {order >= 0 ? order + 1 : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{song.title}</span>
                    {song.artist && (
                      <span className="block truncate text-sm text-stone-500 dark:text-stone-400">
                        {song.artist}
                      </span>
                    )}
                  </span>
                  {alreadyIn.has(song.id) && (
                    <span className="flex shrink-0 items-center gap-1 text-sm text-stone-500">
                      <Check className="size-4" aria-hidden /> In setlist
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <footer className="flex justify-end border-t border-stone-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-stone-800">
          <button
            type="button"
            className={primaryButton}
            disabled={picked.length === 0 || busy}
            onClick={() => onAdd(picked)}
          >
            {busy
              ? "Adding…"
              : picked.length === 0
                ? "Pick songs to add"
                : `Add ${picked.length === 1 ? "1 song" : `${picked.length} songs`}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
