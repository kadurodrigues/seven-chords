import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Library,
  ListOrdered,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useConfirm } from "@/components/ConfirmDialog";
import { SongPicker } from "@/components/SongPicker";
import { dangerButton, field, iconButton, primaryButton, secondaryButton } from "@/components/ui";
import { transposeChord } from "@/lib/chords";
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
      <nav className="mb-6 flex items-center justify-between">
        <Link
          to="/?tab=setlists"
          className={`${iconButton} -ml-3`}
          aria-label="All setlists"
          title="All setlists"
        >
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={`${iconButton} -mr-3`}
            aria-label="Edit setlist details"
            title="Edit setlist details"
          >
            <Pencil className="size-5" aria-hidden />
          </button>
        )}
      </nav>

      {editing ? (
        <DetailsForm setlist={setlist} onDone={() => setEditing(false)} />
      ) : (
        <header className="mb-10">
          <h1 className="text-3xl leading-tight font-bold">{setlist.name}</h1>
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
      )}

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

          <ol className="border-t border-stone-200 dark:border-stone-800">
            {entries.map((entry, index) => {
              const song = songById.get(entry.song_id);
              const title = song?.title ?? "Loading…";
              const moveTo = (direction: -1 | 1) => {
                const position = positionForMove(entries, index, direction);
                if (position !== null) move.mutate({ entryId: entry.id, position });
              };
              const row = (
                <>
                  <span className="text-chord w-9 shrink-0 text-2xl font-bold tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-semibold">{title}</span>
                    {song?.artist && (
                      <span className="block truncate text-stone-500 dark:text-stone-400">
                        {song.artist}
                      </span>
                    )}
                  </span>
                  {song?.key && (
                    <span className="shrink-0 rounded-md border border-stone-200 px-2 py-0.5 text-sm font-bold dark:border-stone-700">
                      {transposeChord(song.key, song.transpose)}
                    </span>
                  )}
                </>
              );
              return (
                <li key={entry.id} className="border-b border-stone-200 dark:border-stone-800">
                  {reordering ? (
                    <div className="flex items-center gap-3 py-3">
                      {row}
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
                    </div>
                  ) : (
                    <Link
                      to={`/setlists/${setlist.id}/play/${index + 1}`}
                      className="-mx-3 flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-stone-50 dark:hover:bg-stone-900"
                    >
                      {row}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => setPicking(true)} className={secondaryButton}>
              <Library className="size-5" aria-hidden /> Add from library
            </button>
            <Link to={`/songs/new?setlist=${setlist.id}`} className={secondaryButton}>
              <Plus className="size-5" aria-hidden /> Add new song
            </Link>
          </div>
        </>
      )}

      {error && <p className="mt-4 text-red-600 dark:text-red-400">{error.message}</p>}

      {entries.length > 0 && !reordering && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
          <div className="mx-auto max-w-3xl px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Link
              to={`/setlists/${setlist.id}/play/1`}
              className={`${primaryButton} w-full py-3.5 text-lg`}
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
function DetailsForm({ setlist, onDone }: { setlist: Setlist; onDone: () => void }) {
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

  return (
    <form onSubmit={submit} className="mb-10">
      <input
        className="w-full bg-transparent text-3xl font-bold outline-none placeholder:text-stone-300 dark:placeholder:text-stone-700"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Gig name"
        aria-label="Gig name"
        required
        maxLength={200}
        autoFocus
      />
      <input
        className={`${field} mt-3 max-w-xs`}
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
        aria-label="Gig date"
      />
      {error && <p className="mt-3 text-red-600 dark:text-red-400">{error.message}</p>}
      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={deleteSetlist}
          className={`${dangerButton} -ml-4`}
          disabled={destroy.isPending}
        >
          <Trash2 className="size-4" aria-hidden /> Delete setlist
        </button>
        <div className="flex-1" />
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </div>
      {dialog}
    </form>
  );
}
