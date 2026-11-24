import { Folder as FolderIcon, ListMusic, MoreHorizontal, Music, Plus, Search } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { useConfirm } from "@/components/ConfirmDialog";
import { FolderDialog } from "@/components/FolderDialog";
import { NextGig } from "@/components/NextGig";
import { Popover } from "@/components/Popover";
import { SongActions } from "@/components/SongActions";
import { SongRow } from "@/components/SongRow";
import { SetlistList } from "@/components/SetlistList";
import { primaryButton } from "@/components/ui";
import { useStoredState } from "@/hooks/useStoredState";
import { useSetlists } from "@/lib/setlists";
import { useLibrary, useUserId } from "@/hooks/useOwned";
import { useShares } from "@/lib/shares";
import {
  folderCounts,
  songsInFolder,
  useCreateFolder,
  useDeleteFolder,
  useFolderItems,
  useFolders,
  useRenameFolder,
  type Folder,
} from "@/lib/folders";
import { sharedWithMe, useSongShares } from "@/lib/songShares";
import { groupByArtist, indexLetter, matchesSearch, useSongs, type Song } from "@/lib/songs";

type Tab = "songs" | "setlists";

export function Home() {
  const [params, setParams] = useSearchParams();
  // Setlists first: most visits are to play the next gig.
  const tab: Tab = params.get("tab") === "songs" ? "songs" : "setlists";
  const songCount = useLibrary().data?.length;
  const setlistCount = useSetlists().data?.length;
  const me = useUserId();
  // A gig you accepted but haven't opened yet. (Open invitations are in the bell.)
  const newShare = useShares().data?.some(
    (s) => s.owner_id !== me && s.status === "accepted" && !s.seen_at,
  );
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
  const readable = useSongs().data;
  const songShares = useSongShares().data;
  const shared = sharedWithMe(readable, songShares, me);
  // Kept per device, so coming back from a song keeps the list where it was.
  const [search, setSearch] = useStoredState("songSearch", "");
  const [focused, setFocused] = useState(false);
  // A folder chosen above the list: only its songs, yours and shared ones alike.
  const folders = useFolders().data ?? [];
  const items = useFolderItems().data ?? [];
  const [folderId, setFolderId] = useStoredState("songFolder", "");
  const folder = folders.find((f) => f.id === folderId) ?? null;
  const listed = folder ? songsInFolder(readable ?? [], items, folder.id) : (songs.data ?? []);
  const visible = listed.filter((song) => matchesSearch(song, search));
  const sharedVisible = folder ? [] : shared.filter(({ song }) => matchesSearch(song, search));
  // Who shared each song shared on its own; songs from a shared setlist have no name.
  const sharedBy = new Map(songShares?.map((s) => [s.song_id, s.owner_name]));
  // A–Z, with letter headings once the library is long, or under each artist.
  const [order, setOrder] = useStoredState<"title" | "artist">("songOrder", "title");
  const groups =
    order === "artist"
      ? groupByArtist(visible).map((g) => ({
          heading: g.artist,
          count: g.songs.length,
          songs: g.songs,
        }))
      : byLetter(visible, !search.trim() && visible.length >= LETTERS_FROM);

  // Beside the folders from tablets up, so the list starts higher; on a phone the
  // folders need the whole row, so it gets its own below them.
  const orderSwitch = (className: string) =>
    listed.length > 1 && (
      <div
        role="group"
        aria-label="Order songs"
        className={`shrink-0 rounded-full bg-stone-100 p-1 dark:bg-stone-900 ${className}`}
      >
        {(
          [
            ["title", "A–Z"],
            ["artist", "By artist"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setOrder(value)}
            aria-pressed={order === value}
            className={`rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap transition-colors ${
              order === value
                ? "bg-white shadow-sm dark:bg-stone-800"
                : "text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    );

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

      {((songs.data?.length ?? 0) > 0 || folders.length > 0) && (
        <FolderChips
          folders={folders}
          counts={folderCounts(readable ?? [], items)}
          selected={folder}
          onSelect={(id) => setFolderId(id)}
          trailing={orderSwitch("hidden sm:inline-flex")}
        />
      )}
      {orderSwitch("mb-4 inline-flex sm:hidden")}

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

      {folder ? (
        listed.length === 0 ? (
          <p className="py-16 text-center text-stone-500">
            No songs in {folder.name} yet. Add some from a song's ⋯ → Folders…
          </p>
        ) : visible.length === 0 ? (
          <p className="py-16 text-center text-stone-500">No songs match “{search}”.</p>
        ) : (
          <SongRows groups={groups} me={me} sharedBy={sharedBy} byArtist={order === "artist"} />
        )
      ) : songs.isPending ? (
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
        <SongRows groups={groups} me={me} sharedBy={sharedBy} byArtist={order === "artist"} />
      )}
    </section>
  );
}

/**
 * The folder chips above the song list: All, each folder with how many songs it
 * holds, and + for a new one. With a folder chosen, ⋯ renames or deletes it.
 */
function FolderChips({
  folders,
  counts,
  selected,
  onSelect,
  trailing,
}: {
  folders: Folder[];
  /** At the end of the row, e.g. the songs' order. */
  trailing?: ReactNode;
  counts: Map<string, number>;
  selected: Folder | null;
  onSelect: (id: string) => void;
}) {
  const create = useCreateFolder();
  const rename = useRenameFolder();
  const remove = useDeleteFolder();
  const { confirm, dialog } = useConfirm();
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const deleteFolder = async () => {
    if (!selected) return;
    closeMenu();
    const confirmed = await confirm({
      title: `Delete the folder “${selected.name}”?`,
      message: "Only the folder goes; its songs stay in your library.",
      confirmLabel: "Delete folder",
      destructive: true,
    });
    if (!confirmed) return;
    onSelect("");
    remove.mutate(selected.id);
  };

  const chip = (active: boolean) =>
    `flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${
      active
        ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
        : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
    }`;

  return (
    <div className="mb-4 flex items-center gap-1.5">
      <div
        role="group"
        aria-label="Folders"
        className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5"
      >
        <button
          type="button"
          onClick={() => onSelect("")}
          aria-pressed={!selected}
          className={chip(!selected)}
        >
          All
        </button>
        {folders.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onSelect(f.id)}
            aria-pressed={selected?.id === f.id}
            className={chip(selected?.id === f.id)}
          >
            <FolderIcon className="size-4 opacity-70" aria-hidden />
            {f.name}
            <span className="font-normal opacity-60 tabular-nums">{counts.get(f.id) ?? 0}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setNaming("new")}
          className={chip(false)}
          aria-label="New folder"
          title="New folder"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
      {trailing}
      {selected && (
        <button
          type="button"
          onClick={(e) => {
            const target = e.currentTarget;
            setMenu((current) => (current ? null : target));
          }}
          aria-haspopup="menu"
          aria-expanded={Boolean(menu)}
          aria-label={`More for the folder ${selected.name}`}
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </button>
      )}
      {menu && selected && (
        <Popover
          anchor={menu}
          placement="auto"
          align="end"
          role="menu"
          className="w-52 p-1.5"
          label={`Folder ${selected.name}`}
          onClose={closeMenu}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu();
              setNaming("rename");
            }}
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={deleteFolder}
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-red-600 hover:bg-stone-100 dark:text-red-400 dark:hover:bg-stone-800"
          >
            Delete folder
          </button>
        </Popover>
      )}
      {naming && (
        <FolderDialog
          folder={naming === "rename" ? (selected ?? undefined) : undefined}
          folders={folders}
          onSave={(name) =>
            naming === "rename" && selected
              ? rename.mutateAsync({ id: selected.id, name })
              : create.mutateAsync(name).then((f) => onSelect(f.id))
          }
          onClose={() => setNaming(null)}
        />
      )}
      {dialog}
    </div>
  );
}

interface SongGroup {
  /** Empty for one plain list with no headings. */
  heading: string;
  /** Shown beside the heading, e.g. an artist's number of songs. */
  count?: number;
  songs: Song[];
}

/** Songs under letter headings when `lettered`, otherwise as one plain list. */
function byLetter(songs: Song[], lettered: boolean): SongGroup[] {
  const groups = new Map<string, Song[]>();
  for (const song of songs) {
    const letter = lettered ? indexLetter(song) : "";
    groups.set(letter, [...(groups.get(letter) ?? []), song]);
  }
  return [...groups].map(([heading, songs]) => ({ heading, songs }));
}

function SongRows({
  groups,
  me,
  sharedBy,
  byArtist,
}: {
  /** Under artist headings: the rows leave the artist out. */
  byArtist: boolean;
  groups: SongGroup[];
  me: string | undefined;
  /** Who shared a song with you, by song id; a folder can hold bandmates' songs. */
  sharedBy: Map<string, string>;
}) {
  return (
    <div>
      {groups.map(({ heading, count, songs: group }) => (
        <section key={heading} aria-label={heading || undefined}>
          {heading && (
            <h2 className="sticky top-0 z-10 flex items-baseline gap-2 bg-white/95 pt-4 pb-1 text-sm font-bold text-stone-500 backdrop-blur dark:bg-stone-950/95">
              <span className="truncate">{heading}</span>
              {count !== undefined && (
                <span className="font-normal text-stone-400 tabular-nums">{count}</span>
              )}
            </h2>
          )}
          <ul>
            {group.map((song) => (
              <li key={song.id}>
                <SongRow
                  song={song}
                  to={`/songs/${song.id}`}
                  showArtist={!byArtist}
                  // A bandmate's song, in one of your folders.
                  note={
                    song.user_id !== me
                      ? `From ${sharedBy.get(song.id) || "a bandmate"}`
                      : undefined
                  }
                  trailing={<SongActions song={song} place="list" canEdit={song.user_id === me} />}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
