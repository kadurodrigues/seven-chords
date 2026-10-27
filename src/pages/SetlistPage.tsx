import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ClipboardPaste,
  Library,
  Pencil,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { SongPicker } from "@/components/SongPicker";
import { dangerButton, field, iconButton, primaryButton, secondaryButton } from "@/components/ui";
import { transposeChord } from "@/lib/chords";
import {
  formatGigDate,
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
  const navigate = useNavigate();
  const { setlist, entries, isPending } = useSetlist(id);
  const songs = useSongs();
  const add = useAddToSetlist();
  const remove = useRemoveFromSetlist();
  const move = useMoveInSetlist();
  const destroy = useDeleteSetlist();
  const [editing, setEditing] = useState(false);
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
  const deleteSetlist = async () => {
    if (!confirm(`Delete the setlist “${setlist.name}”? The songs stay in your library.`)) return;
    const deleted = await destroy.mutateAsync(setlist.id).then(
      () => true,
      () => false,
    );
    if (deleted) navigate("/?tab=setlists", { replace: true });
  };

  return (
    <main className="mx-auto max-w-3xl px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
      <header className="mb-6 flex items-start gap-2">
        <Link
          to="/?tab=setlists"
          className={`${iconButton} -ml-3`}
          aria-label="All setlists"
          title="All setlists"
        >
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
        {editing ? (
          <SetlistForm setlist={setlist} onDone={() => setEditing(false)} />
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold">{setlist.name}</h1>
              <p className="mt-1 flex items-center gap-2 text-stone-500 dark:text-stone-400">
                <CalendarDays className="size-4" aria-hidden />
                {formatGigDate(setlist.gig_date)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={iconButton}
              aria-label="Rename or change date"
              title="Rename or change date"
            >
              <Pencil className="size-5" aria-hidden />
            </button>
            {entries.length > 0 && (
              <Link to={`/setlists/${setlist.id}/play/1`} className={primaryButton}>
                <Play className="size-5" aria-hidden /> Play
              </Link>
            )}
          </>
        )}
      </header>

      {entries.length === 0 ? (
        <p className="py-10 text-center text-stone-500">
          No songs yet. Add them from your library or paste a new one.
        </p>
      ) : (
        <ol className="divide-y divide-stone-200 dark:divide-stone-800">
          {entries.map((entry, index) => {
            const song = songById.get(entry.song_id);
            const moveTo = (direction: -1 | 1) => {
              const position = positionForMove(entries, index, direction);
              if (position !== null) move.mutate({ entryId: entry.id, position });
            };
            return (
              <li key={entry.id} className="flex items-center gap-2 py-2">
                <span className="w-7 shrink-0 text-right font-semibold text-stone-400 tabular-nums">
                  {index + 1}
                </span>
                <Link
                  to={`/setlists/${setlist.id}/play/${index + 1}`}
                  className="min-w-0 flex-1 rounded-lg px-2 py-1.5 hover:bg-stone-50 dark:hover:bg-stone-900"
                >
                  <span className="block truncate text-lg font-semibold">
                    {song?.title ?? "Loading…"}
                  </span>
                  {song?.artist && (
                    <span className="block truncate text-stone-500 dark:text-stone-400">
                      {song.artist}
                    </span>
                  )}
                </Link>
                {song?.key && (
                  <span className="text-chord w-12 shrink-0 text-right font-bold">
                    {transposeChord(song.key, song.transpose)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => moveTo(-1)}
                  disabled={index === 0}
                  className={`${iconButton} disabled:opacity-25`}
                  aria-label={`Move ${song?.title ?? "song"} up`}
                >
                  <ArrowUp className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => moveTo(1)}
                  disabled={index === entries.length - 1}
                  className={`${iconButton} disabled:opacity-25`}
                  aria-label={`Move ${song?.title ?? "song"} down`}
                >
                  <ArrowDown className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => remove.mutate(entry.id)}
                  className={iconButton}
                  aria-label={`Remove ${song?.title ?? "song"} from setlist`}
                >
                  <X className="size-5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={() => setPicking(true)} className={secondaryButton}>
          <Library className="size-5" aria-hidden /> Add from library
        </button>
        <Link to={`/songs/new?setlist=${setlist.id}`} className={secondaryButton}>
          <ClipboardPaste className="size-5" aria-hidden /> Paste a new song
        </Link>
      </div>

      {(add.error || remove.error || move.error || destroy.error) && (
        <p className="mt-4 text-red-600 dark:text-red-400">
          {(add.error ?? remove.error ?? move.error ?? destroy.error)?.message}
        </p>
      )}

      <div className="mt-12 flex justify-end">
        <button
          type="button"
          onClick={deleteSetlist}
          className={dangerButton}
          disabled={destroy.isPending}
        >
          <Trash2 className="size-4" aria-hidden /> Delete setlist
        </button>
      </div>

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

function SetlistForm({ setlist, onDone }: { setlist: Setlist; onDone: () => void }) {
  const save = useSaveSetlist();
  const [name, setName] = useState(setlist.name);
  const [date, setDate] = useState(setlist.gig_date);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await save
      .mutateAsync({ id: setlist.id, fields: { name: name.trim(), gig_date: date } })
      .catch(() => null);
    if (saved) onDone();
  };

  return (
    <form onSubmit={submit} className="flex-1 space-y-3">
      <input
        className={`${field} text-xl font-bold`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        maxLength={200}
        autoFocus
        aria-label="Gig name"
      />
      <input
        className={field}
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
        aria-label="Gig date"
      />
      {save.error && <p className="text-red-600 dark:text-red-400">{save.error.message}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          Save
        </button>
      </div>
    </form>
  );
}
