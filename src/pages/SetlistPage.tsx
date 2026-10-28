import {
  ArrowDown,
  ArrowUp,
  Library,
  ListOrdered,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useConfirm } from "@/components/ConfirmDialog";
import { SongPicker } from "@/components/SongPicker";
import { HeaderBack } from "@/components/AppHeader";
import { SongActions } from "@/components/SongActions";
import { SongRow } from "@/components/SongRow";
import { dangerButton, field, iconButton, primaryButton, secondaryButton } from "@/components/ui";
import {
  gigWhen,
  parseGigDate,
  positionForMove,
  useAddToSetlist,
  useDeleteSetlist,
  useMoveInSetlist,
  useRemoveFromSetlist,
  useSaveSetlist,
  useSetlist,
  type Setlist,
} from "@/lib/setlists";
import { useSongs } from "@/lib/songs";

export function SetlistPage() {
  const { id } = useParams();
  const { setlist, entries, isPending } = useSetlist(id);
  const songs = useSongs();
  const add = useAddToSetlist();
  const remove = useRemoveFromSetlist();
  const move = useMoveInSetlist();
  const [editing, setEditing] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [picking, setPicking] = useState(false);

  if (!setlist)
    return (
      <main className="px-5 py-16 text-center text-stone-500">
        {isPending ? (
          "Loading…"
        ) : (
          <>
            <p className="mb-4">This setlist doesn't exist, or it was deleted.</p>
            <Link to="/?tab=setlists" className="font-semibold text-amber-600 underline">
              Back to setlists
            </Link>
          </>
        )}
      </main>
    );

  const songById = new Map(songs.data?.map((song) => [song.id, song]));
  const when = gigWhen(setlist.gig_date);
  const error = add.error ?? remove.error ?? move.error;

  return (
    <main className="mx-auto max-w-3xl px-5 pt-4 pb-32">
      <HeaderBack to="/?tab=setlists" label="Setlists" />
      {editing && <DetailsDialog setlist={setlist} onDone={() => setEditing(false)} />}

      <header className="mb-10">
        <div className="flex items-start gap-1">
          <h1 className="min-w-0 pt-1 text-3xl leading-tight font-bold">{setlist.name}</h1>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={`${iconButton} text-stone-500!`}
            aria-label="Edit setlist details"
            title="Edit setlist details"
          >
            <Pencil className="size-5" aria-hidden />
          </button>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-stone-600 dark:text-stone-300">
          {parseGigDate(setlist.gig_date).toLocaleDateString(undefined, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
          <span
            className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${
              when === "Played"
                ? "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
                : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
            }`}
          >
            {when}
          </span>
        </p>
      </header>

      {entries.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StartTile
            icon={Library}
            title="Add from library"
            detail="Pick songs you already have, in the order you'll play them."
            onClick={() => setPicking(true)}
          />
          <StartTile
            icon={Plus}
            title="Add new song"
            detail="Paste one from a chord site. It's saved to your library too."
            to={`/songs/new?setlist=${setlist.id}`}
          />
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-stone-500 dark:text-stone-400">
              {entries.length === 1 ? "1 song" : `${entries.length} songs`}
            </h2>
            <button
              type="button"
              onClick={() => setReordering((r) => !r)}
              aria-pressed={reordering}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                reordering
                  ? "bg-amber-500 text-stone-950"
                  : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
              }`}
            >
              <ListOrdered className="size-4" aria-hidden />
              {reordering ? "Done" : "Reorder"}
            </button>
          </div>

          <ol>
            {entries.map((entry, index) => {
              const song = songById.get(entry.song_id);
              const title = song?.title ?? "Loading…";
              const moveTo = (direction: -1 | 1) => {
                const position = positionForMove(entries, index, direction);
                if (position !== null) move.mutate({ entryId: entry.id, position });
              };
              // The running order, kept quiet so the row matches the library's.
              const order = (
                <span className="w-6 shrink-0 text-right text-sm font-semibold text-stone-400 tabular-nums">
                  {index + 1}
                </span>
              );
              return (
                <li key={entry.id}>
                  <SongRow
                    song={song}
                    to={reordering ? undefined : `/setlists/${setlist.id}/play/${index + 1}`}
                    leading={order}
                    trailing={
                      !reordering ? (
                        song && (
                          <SongActions
                            song={song}
                            place="list"
                            onRemoveFromSetlist={() => remove.mutate(entry.id)}
                          />
                        )
                      ) : (
                        <div className="flex shrink-0">
                          <button
                            type="button"
                            onClick={() => moveTo(-1)}
                            disabled={index === 0}
                            className={`${iconButton} disabled:opacity-25`}
                            aria-label={`Move ${title} up`}
                          >
                            <ArrowUp className="size-5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveTo(1)}
                            disabled={index === entries.length - 1}
                            className={`${iconButton} disabled:opacity-25`}
                            aria-label={`Move ${title} down`}
                          >
                            <ArrowDown className="size-5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove.mutate(entry.id)}
                            className={`${iconButton} text-red-600! dark:text-red-400!`}
                            aria-label={`Remove ${title} from setlist`}
                          >
                            <X className="size-5" aria-hidden />
                          </button>
                        </div>
                      )
                    }
                  />
                </li>
              );
            })}
          </ol>
        </>
      )}

      {error && <p className="mt-4 text-red-600 dark:text-red-400">{error.message}</p>}

      {entries.length > 0 && !reordering && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
          {/* Adding on the left, playing on the right; on a phone the add buttons
              keep only their icons so the bar stays on one line. */}
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={secondaryButton}
              aria-label="Add from library"
              title="Add from library"
            >
              <Library className="size-5" aria-hidden />
              <span className="hidden sm:inline">Add from library</span>
            </button>
            <Link
              to={`/songs/new?setlist=${setlist.id}`}
              className={secondaryButton}
              aria-label="Add new song"
              title="Add new song"
            >
              <Plus className="size-5" aria-hidden />
              <span className="hidden sm:inline">Add new song</span>
            </Link>
            <Link
              to={`/setlists/${setlist.id}/play/1`}
              className={`${primaryButton} ml-auto text-lg`}
            >
              <Play className="size-5 fill-current" aria-hidden /> Play setlist
            </Link>
          </div>
        </div>
      )}

      {picking && (
        <SongPicker
          alreadyIn={new Set(entries.map((e) => e.song_id))}
          busy={add.isPending}
          onClose={() => setPicking(false)}
          onAdd={(songIds) =>
            add.mutate({ setlistId: setlist.id, songIds }, { onSuccess: () => setPicking(false) })
          }
        />
      )}
    </main>
  );
}

/** One of the two ways to start an empty setlist. */
function StartTile({
  icon: Icon,
  title,
  detail,
  onClick,
  to,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  onClick?: () => void;
  to?: string;
}) {
  const className =
    "flex flex-col items-start gap-3 rounded-2xl border-2 border-dashed border-stone-300 p-5 text-left transition-colors hover:border-amber-500 hover:bg-amber-50/50 dark:border-stone-700 dark:hover:bg-amber-500/5";
  const content = (
    <>
      <span className="flex size-11 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <Icon className="size-5" aria-hidden />
      </span>
      <span>
        <span className="block text-lg font-semibold">{title}</span>
        <span className="mt-1 block text-stone-500 dark:text-stone-400">{detail}</span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}

/** Rename, move to another date, or delete the setlist. */
/** Name, date and delete for the setlist, over the page. */
function DetailsDialog({ setlist, onDone }: { setlist: Setlist; onDone: () => void }) {
  const navigate = useNavigate();
  const save = useSaveSetlist();
  const destroy = useDeleteSetlist();
  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState(setlist.name);
  const [date, setDate] = useState(setlist.gig_date);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await save
      .mutateAsync({ id: setlist.id, fields: { name: name.trim(), gig_date: date } })
      .catch(() => null);
    if (saved) onDone();
  };

  const deleteSetlist = async () => {
    const confirmed = await confirm({
      title: `Delete “${setlist.name}”?`,
      message: "The setlist is removed. Its songs stay in your library.",
      confirmLabel: "Delete setlist",
      destructive: true,
    });
    if (!confirmed) return;
    const deleted = await destroy.mutateAsync(setlist.id).then(
      () => true,
      () => false,
    );
    if (deleted) navigate("/?tab=setlists", { replace: true });
  };

  const error = save.error ?? destroy.error;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !dialog && onDone();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onDone]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onDone()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="setlist-details-title"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="setlist-details-title" className="text-lg font-bold">
          Edit setlist
        </h2>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Gig name
          </span>
          <input
            className={`${field} w-full`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
            autoFocus
          />
        </label>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Date
          </span>
          <input
            className={`${field} w-full`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>
        {error && <p className="mt-3 text-red-600 dark:text-red-400">{error.message}</p>}
        <div className="mt-6 flex items-center gap-2">
          <button
            type="button"
            onClick={deleteSetlist}
            className={`${dangerButton} -ml-3`}
            disabled={destroy.isPending}
          >
            <Trash2 className="size-4" aria-hidden /> Delete
          </button>
          <div className="flex-1" />
          <button type="button" onClick={onDone} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
      {dialog}
    </div>
  );
}
