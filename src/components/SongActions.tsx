import {
  Check,
  ChevronLeft,
  ListMinus,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Type,
  AudioLines,
  SlidersHorizontal,
  Grid2x2,
  Hash,
  Highlighter,
  Metronome,
  MonitorPlay,
  Mic,
  Folder as FolderIcon,
  FolderPlus,
  Guitar,
  Clock,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { useOwnSetlists, useUserId } from "@/hooks/useOwned";
import { gigWhen, parseGigDate, todayIso, useAddToSetlist, useEntries } from "@/lib/setlists";
import {
  folderNameProblem,
  useCreateFolder,
  useFolderItems,
  useFolders,
  useToggleFolderSong,
} from "@/lib/folders";
import { useRemoveSongShare, useSongShares } from "@/lib/songShares";
import { useDeleteSong, type Song } from "@/lib/songs";

import { useConfirm } from "./ConfirmDialog";
import type { SongViewControls, Toggle } from "./SongView";
import { Popover } from "./Popover";
import { SongShareDialog } from "./ShareDialog";

/**
 * The ⋯ button for one song. In a list it's about where the song is used: add it
 * to a setlist (inside a setlist, also take it out of that one). On a
 * song's own screen it's about the song itself: how it's shown (lyric mode, chord
 * diagrams), its audio and YouTube video, and for your own songs edit or delete.
 */
export function SongActions({
  song,
  place,
  afterDelete,
  onRemoveFromSetlist,
  onSetGigDetails,
  returnTo,
  controls,
  canEdit = true,
}: {
  song: Song;
  place: "list" | "song";
  /** Where to go once the song is deleted; stays put when not given. */
  afterDelete?: string;
  /** Given in a setlist: adds "Remove from setlist", which leaves the song in the library. */
  onRemoveFromSetlist?: () => void;
  /** Given in a setlist: adds "Singer and intro…", for who sings it and starts it at this gig. */
  onSetGigDetails?: () => void;
  /** Where the editor goes back to, when not the song's own screen. */
  returnTo?: string;
  /** On a song's screen: the view's switches, from SongView. */
  controls?: SongViewControls;
  /** False for a bandmate's song, which can be played but not changed. */
  canEdit?: boolean;
}) {
  const navigate = useNavigate();
  const remove = useDeleteSong();
  const { confirm, dialog } = useConfirm();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [view, setView] = useState<"actions" | "setlists" | "folders">("actions");
  const [sharing, setSharing] = useState(false);
  const close = useCallback(() => setAnchor(null), []);
  const me = useUserId();
  const songShares = useSongShares();
  const leave = useRemoveSongShare();
  // A bandmate's song shared with you on its own (not only through a setlist).
  const sharedToMe = canEdit
    ? undefined
    : songShares.data?.find((s) => s.song_id === song.id && s.owner_id !== me);

  const leaveShare = async () => {
    if (!sharedToMe) return;
    close();
    const confirmed = await confirm({
      title: `Remove “${song.title}”?`,
      message: `It's taken off your songs. ${sharedToMe.owner_name || "Your bandmate"} can share it with you again.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;
    if (afterDelete) navigate(afterDelete, { replace: true });
    leave.mutate({ share: sharedToMe, leaving: true });
  };

  const destroy = async () => {
    close();
    const confirmed = await confirm({
      title: `Delete “${song.title}”?`,
      message: "It's removed from your library and from any setlists it's in.",
      confirmLabel: "Delete song",
      destructive: true,
    });
    if (!confirmed) return;
    // Leave first: once the song is gone from the cache, the page showing it unmounts.
    if (afterDelete) navigate(afterDelete, { replace: true });
    remove.mutate(song.id);
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          const target = e.currentTarget;
          setView("actions");
          setAnchor((current) => (current ? null : target));
        }}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-label={`More for ${song.title}`}
        title="More"
        className={
          place === "song"
            ? // In the song toolbar, sized and shaded like the buttons beside it.
              "flex size-10 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-200 active:bg-stone-300 aria-expanded:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800 dark:aria-expanded:bg-stone-800"
            : // In a list, a bigger target than the row's other buttons, for fingers on a tablet.
              "flex size-12 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 active:bg-stone-200 aria-expanded:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 dark:active:bg-stone-700 dark:aria-expanded:bg-stone-800"
        }
      >
        <MoreHorizontal className={place === "song" ? "size-5" : "size-6"} aria-hidden />
      </button>

      {anchor && (
        <Popover
          anchor={anchor}
          placement="auto"
          align="end"
          role="menu"
          className="w-64 p-1.5"
          label={`Actions for ${song.title}`}
          onClose={close}
        >
          {view === "actions" ? (
            <>
              {controls && (
                <>
                  <Section>View</Section>
                  {controls.textSize && (
                    <div className="flex items-center gap-2 px-3 py-1.5 sm:hidden">
                      <Type className="size-4 text-stone-500" aria-hidden />
                      <span className="flex-1">Text size</span>
                      <div
                        role="group"
                        aria-label="Text size"
                        className="flex items-center gap-1 rounded-full bg-stone-100 p-0.5 dark:bg-stone-800"
                      >
                        <button
                          type="button"
                          onClick={controls.textSize.smaller}
                          disabled={!controls.textSize.canSmaller}
                          aria-label="Smaller text"
                          className="flex size-8 items-center justify-center rounded-full text-xs font-semibold hover:bg-stone-200 disabled:opacity-30 dark:hover:bg-stone-700"
                        >
                          A−
                        </button>
                        <button
                          type="button"
                          onClick={controls.textSize.larger}
                          disabled={!controls.textSize.canLarger}
                          aria-label="Larger text"
                          className="flex size-8 items-center justify-center rounded-full text-base font-semibold hover:bg-stone-200 disabled:opacity-30 dark:hover:bg-stone-700"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  )}
                  <Switch icon={Type} toggle={controls.lyricMode} close={close}>
                    Lyric mode
                  </Switch>
                  {controls.chordDiagrams && (
                    <Switch icon={Grid2x2} toggle={controls.chordDiagrams} close={close}>
                      Chord diagrams
                    </Switch>
                  )}
                  {controls.numbers && (
                    <Switch icon={Hash} toggle={controls.numbers} close={close}>
                      Nashville numbers
                    </Switch>
                  )}
                  {controls.capo && (
                    <Item
                      icon={Guitar}
                      detail={
                        controls.capo.value > 0 ? controls.capo.label.replace(/^Capo /, "") : "None"
                      }
                      onClick={() => {
                        const button = anchor;
                        close();
                        if (button) controls.capo?.open(button);
                      }}
                    >
                      Capo
                    </Item>
                  )}
                  <Section>Media</Section>
                  {controls.audio && (
                    <Switch icon={AudioLines} toggle={controls.audio} close={close}>
                      Audio
                    </Switch>
                  )}
                  {controls.stems && (
                    <Switch icon={SlidersHorizontal} toggle={controls.stems} close={close}>
                      Mixer
                    </Switch>
                  )}
                  {controls.lineHighlight && (
                    <Switch icon={Highlighter} toggle={controls.lineHighlight} close={close}>
                      Highlight line
                    </Switch>
                  )}
                  {controls.youtube && (
                    <Switch
                      icon={MonitorPlay}
                      toggle={controls.youtube}
                      close={close}
                      disabled={controls.youtube.disabled}
                    >
                      {controls.youtube.disabled ? "YouTube (needs internet)" : "YouTube"}
                    </Switch>
                  )}
                  <Switch icon={Metronome} toggle={controls.click} close={close}>
                    Click
                  </Switch>
                  {controls.sync && (
                    <Switch icon={Clock} toggle={controls.sync} close={close}>
                      Mark lines
                    </Switch>
                  )}
                  <Section>Song</Section>
                </>
              )}
              {/* Your own folders, for any song you can see, yours or shared. */}
              <Item icon={FolderIcon} onClick={() => setView("folders")}>
                Folders…
              </Item>
              {place === "song"
                ? canEdit && (
                    <Item
                      icon={Pencil}
                      to={`/songs/${song.id}/edit${returnTo ? `?back=${encodeURIComponent(returnTo)}` : ""}`}
                    >
                      Edit
                    </Item>
                  )
                : // A bandmate's song shared with you can go in your setlists too.
                  (canEdit || sharedToMe) && (
                    <Item icon={ListPlus} onClick={() => setView("setlists")}>
                      Add to setlist…
                    </Item>
                  )}
              {canEdit && (
                <Item
                  icon={UserPlus}
                  onClick={() => {
                    close();
                    setSharing(true);
                  }}
                >
                  Share…
                </Item>
              )}
              {sharedToMe && (
                <>
                  {!controls && <Divider />}
                  <Item icon={UserMinus} onClick={leaveShare} danger>
                    Remove from my songs
                  </Item>
                </>
              )}
              {place === "list" && onSetGigDetails && (
                <Item
                  icon={Mic}
                  onClick={() => {
                    close();
                    onSetGigDetails();
                  }}
                >
                  Singer and intro…
                </Item>
              )}
              {place === "list" && onRemoveFromSetlist && (
                <Item
                  icon={ListMinus}
                  onClick={() => {
                    close();
                    onRemoveFromSetlist();
                  }}
                >
                  Remove from setlist
                </Item>
              )}
              {/* Deleting lives on the song's own screen, away from the list's quick
                  setlist actions, so it can't be picked by mistake while adding. */}
              {canEdit && place === "song" && (
                <>
                  <Divider />
                  <Item icon={Trash2} onClick={destroy} danger>
                    Delete
                  </Item>
                </>
              )}
            </>
          ) : view === "setlists" ? (
            <SetlistChoices song={song} onBack={() => setView("actions")} onDone={close} />
          ) : (
            <FolderChoices song={song} onBack={() => setView("actions")} />
          )}
        </Popover>
      )}

      {sharing && <SongShareDialog song={song} onClose={() => setSharing(false)} />}
      {remove.error && (
        <span role="alert" className="sr-only">
          Couldn't delete {song.title}: {remove.error.message}
        </span>
      )}
      {dialog}
    </>
  );
}

/**
 * The menu's second step for folders: tick the folders the song is in (it can be in
 * several), or make a new one, which the song goes straight into.
 */
function FolderChoices({ song, onBack }: { song: Song; onBack: () => void }) {
  const folders = useFolders();
  const items = useFolderItems();
  const toggle = useToggleFolderSong();
  const create = useCreateFolder();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const all = folders.data ?? [];
  const holds = (folderId: string) =>
    items.data?.some((i) => i.folder_id === folderId && i.song_id === song.id) ?? false;

  const createFolder = async (event: FormEvent) => {
    event.preventDefault();
    const why = folderNameProblem(name, all);
    if (why) return setProblem(why);
    const folder = await create.mutateAsync(name).catch((e: unknown) => {
      setProblem(e instanceof Error ? e.message : "Couldn't make the folder.");
      return null;
    });
    if (!folder) return;
    toggle.mutate({ folderId: folder.id, songId: song.id, inFolder: true });
    setName("");
    setNaming(false);
  };

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
      >
        <ChevronLeft className="size-4" aria-hidden /> Folders
      </button>
      <div className="max-h-72 overflow-y-auto">
        {all.length === 0 && !naming && (
          <p className="px-3 py-2 text-sm text-stone-500 dark:text-stone-400">
            No folders yet. Make one to group songs, e.g. “Worship” or “Rock covers”.
          </p>
        )}
        {all.map((folder) => {
          const inIt = holds(folder.id);
          return (
            <button
              key={folder.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={inIt}
              onClick={() =>
                toggle.mutate({ folderId: folder.id, songId: song.id, inFolder: !inIt })
              }
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <FolderIcon className="size-4 text-stone-500" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              {inIt && <Check className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />}
            </button>
          );
        })}
      </div>
      {naming ? (
        <form onSubmit={createFolder} className="mt-1 flex gap-1.5 px-1 pb-1">
          <input
            className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-transparent px-2.5 py-1.5 outline-none focus:border-amber-500 dark:border-stone-700"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setProblem(null);
            }}
            placeholder="Folder name"
            maxLength={60}
            aria-label="New folder name"
            autoFocus
          />
          <button
            type="submit"
            disabled={create.isPending}
            className="rounded-lg bg-amber-500 px-3 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
          >
            Add
          </button>
        </form>
      ) : (
        <Item icon={FolderPlus} onClick={() => setNaming(true)}>
          New folder…
        </Item>
      )}
      {(problem || toggle.error) && (
        <p className="px-2 py-1 text-sm text-red-600 dark:text-red-400">
          {problem ?? toggle.error?.message}
        </p>
      )}
    </div>
  );
}

/** The menu's second step: which setlist to add the song to. */
function SetlistChoices({
  song,
  onBack,
  onDone,
}: {
  song: Song;
  onBack: () => void;
  onDone: () => void;
}) {
  const setlists = useOwnSetlists();
  const entries = useEntries();
  const add = useAddToSetlist();
  const [added, setAdded] = useState<string | null>(null);

  const today = todayIso();
  const all = setlists.data ?? [];
  // Upcoming gigs first, soonest at the top; then past gigs, latest first.
  const ordered = [
    ...all.filter((s) => s.gig_date >= today).reverse(),
    ...all.filter((s) => s.gig_date < today),
  ];
  const contains = (setlistId: string) =>
    entries.data?.some((e) => e.setlist_id === setlistId && e.song_id === song.id);

  const choose = (setlistId: string) =>
    add.mutate(
      { setlistId, songIds: [song.id] },
      {
        onSuccess: () => {
          setAdded(setlistId);
          setTimeout(onDone, 700);
        },
      },
    );

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
      >
        <ChevronLeft className="size-4" aria-hidden /> Add to setlist
      </button>
      <div className="max-h-72 overflow-y-auto">
        {ordered.length === 0 && (
          <Link
            to="/"
            onClick={onDone}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Plus className="size-4 text-stone-500" aria-hidden /> Make your first setlist
          </Link>
        )}
        {ordered.map((setlist) => {
          const date = parseGigDate(setlist.gig_date);
          const already = contains(setlist.id);
          return (
            <button
              key={setlist.id}
              type="button"
              role="menuitem"
              disabled={add.isPending || added !== null}
              onClick={() => choose(setlist.id)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-stone-100 disabled:hover:bg-transparent dark:hover:bg-stone-800"
            >
              <span className="text-chord flex size-9 shrink-0 flex-col items-center justify-center rounded-lg bg-amber-100/70 leading-none dark:bg-amber-500/10">
                <span className="text-[10px] font-semibold">
                  {date.toLocaleDateString(undefined, { month: "short" })}
                </span>
                <span className="text-sm font-bold">{date.getDate()}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{setlist.name}</span>
                <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                  {added === setlist.id
                    ? "Added"
                    : already
                      ? "Already in it; adds it again"
                      : gigWhen(setlist.gig_date)}
                </span>
              </span>
              {added === setlist.id && <Check className="size-5 text-amber-600" aria-hidden />}
            </button>
          );
        })}
      </div>
      {add.error && (
        <p className="px-2 py-1 text-sm text-red-600 dark:text-red-400">{add.error.message}</p>
      )}
    </div>
  );
}

/** A heading over a group of the menu's items, e.g. "Media". */
function Section({ children }: { children: string }) {
  return (
    <p className="px-3 pt-2.5 pb-1 text-xs font-semibold text-stone-500 first:pt-1 dark:text-stone-400">
      {children}
    </p>
  );
}

function Divider() {
  return <div className="mx-2 my-1 h-px bg-stone-200 dark:bg-stone-800" />;
}

/** A menu item that switches something on or off, ticked while on; picking it closes the menu. */
function Switch({
  icon,
  toggle,
  close,
  disabled,
  children,
}: {
  icon: LucideIcon;
  toggle: Toggle;
  close: () => void;
  disabled?: boolean;
  children: string;
}) {
  return (
    <Item
      icon={icon}
      checked={toggle.on}
      disabled={disabled}
      onClick={() => {
        close();
        toggle.toggle();
      }}
    >
      {children}
    </Item>
  );
}

function Item({
  icon: Icon,
  to,
  onClick,
  danger = false,
  checked,
  disabled,
  detail,
  children,
}: {
  icon: LucideIcon;
  /** Its current setting, shown at the end, e.g. "2nd fret". */
  detail?: string;
  to?: string;
  onClick?: () => void;
  danger?: boolean;
  /** Makes it a switch, ticked while on. */
  checked?: boolean;
  disabled?: boolean;
  children: string;
}) {
  const className = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-stone-100 dark:hover:bg-stone-800 ${
    danger ? "text-red-600 dark:text-red-400" : ""
  }`;
  const icon = <Icon className={`size-4 ${danger ? "" : "text-stone-500"}`} aria-hidden />;
  return to ? (
    <Link to={to} role="menuitem" className={className}>
      {icon}
      {children}
    </Link>
  ) : (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      onClick={onClick}
      disabled={disabled}
      className={`${className} disabled:opacity-40 disabled:hover:bg-transparent`}
    >
      {icon}
      <span className="flex-1">{children}</span>
      {detail && <span className="text-sm text-stone-500 dark:text-stone-400">{detail}</span>}
      {checked && <Check className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />}
    </button>
  );
}
