import { Check, Folder as FolderIcon, Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useSetlistSongs } from "@/hooks/useOwned";
import { folderCounts, songsInFolder, useFolderItems, useFolders } from "@/lib/folders";
import { matchesSearch } from "@/lib/songs";

import { iconButton, primaryButton } from "./ui";

/**
 * A full-screen list of the library for picking songs to add to a setlist, which
 * can be narrowed to one of your folders. Only your own songs: a setlist holds
 * those alone, so bandmates' songs filed in a folder aren't offered.
 */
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
  // Yours, and bandmates' songs shared with you.
  const songs = useSetlistSongs();
  const [search, setSearch] = useState("");
  // In the order they were ticked, which is the order they're added in.
  const [picked, setPicked] = useState<string[]>([]);
  const folders = useFolders().data ?? [];
  const items = useFolderItems().data ?? [];
  const [folderId, setFolderId] = useState("");
  const folder = folders.find((f) => f.id === folderId) ?? null;
  const library = songs.data ?? [];
  const counts = folderCounts(library, items);
  // Folders with none of your own songs have nothing to offer here.
  const usable = folders.filter((f) => (counts.get(f.id) ?? 0) > 0);
  const listed = folder ? songsInFolder(library, items, folder.id) : library;
  const visible = listed.filter((song) => matchesSearch(song, search));
  const unpicked = visible.filter((song) => !picked.includes(song.id));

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

        {usable.length > 0 && (
          <div className="mx-4 mt-3 flex items-center gap-2">
            <div
              role="group"
              aria-label="Folders"
              className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5"
            >
              {[{ id: "", name: "All" }, ...usable].map((f) => {
                const active = f.id === (folder?.id ?? "");
                return (
                  <button
                    key={f.id || "all"}
                    type="button"
                    onClick={() => setFolderId(f.id)}
                    aria-pressed={active}
                    className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
                        : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
                    }`}
                  >
                    {f.id && <FolderIcon className="size-3.5 opacity-70" aria-hidden />}
                    {f.name}
                    {f.id && (
                      <span className="font-normal opacity-60 tabular-nums">
                        {counts.get(f.id)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {/* Building a set from a folder: tick everything shown in one go. */}
            {folder && unpicked.length > 0 && (
              <button
                type="button"
                onClick={() => setPicked((current) => [...current, ...unpicked.map((s) => s.id)])}
                className="shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10"
              >
                Pick all
              </button>
            )}
          </div>
        )}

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
