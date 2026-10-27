import { ChevronLeft, Eye, Pencil, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, type ClipboardEvent, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { SongSheet } from "@/components/SongSheet";
import {
  dangerButton,
  field,
  iconButton,
  label,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { guessKey, looksLikeChordPro, parseChordPro, songChords } from "@/lib/chordpro";
import { convertToChordPro } from "@/lib/importer";
import { useAddToSetlist, useSetlists } from "@/lib/setlists";
import { useDeleteSong, useSaveSong, useSong, type Song, type SongFields } from "@/lib/songs";

const EMPTY: SongFields = { title: "", artist: "", key: "", capo: 0, content: "" };

/** /songs/new and /songs/:id/edit. */
export function SongEditor() {
  const { id } = useParams();
  const { data: song, isPending } = useSong(id);

  if (id && !song)
    return (
      <p className="px-5 py-16 text-center text-stone-500">
        {isPending ? "Loading…" : "This song doesn't exist, or it was deleted."}
      </p>
    );
  return <SongForm key={id ?? "new"} song={song} />;
}

function SongForm({ song }: { song?: Song }) {
  const navigate = useNavigate();
  const save = useSaveSong();
  const addToSetlist = useAddToSetlist();
  // Opened from a setlist's "Paste a new song": the new song joins that setlist too.
  const [params] = useSearchParams();
  const setlists = useSetlists();
  const setlist = song ? undefined : setlists.data?.find((s) => s.id === params.get("setlist"));
  const remove = useDeleteSong();
  const initial: SongFields = song
    ? {
        title: song.title,
        artist: song.artist,
        key: song.key,
        capo: song.capo,
        content: song.content,
      }
    : EMPTY;
  const [fields, setFields] = useState(initial);
  const [preview, setPreview] = useState(false);
  /** What the last Convert did, until the text changes. */
  const [notice, setNotice] = useState<string | null>(null);

  const parsed = useMemo(() => parseChordPro(fields.content), [fields.content]);
  const keyGuess = guessKey(parsed);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);
  const backTo = song ? `/songs/${song.id}` : setlist ? `/setlists/${setlist.id}` : "/";

  const set = <K extends keyof SongFields>(name: K, value: SongFields[K]) =>
    setFields((f) => ({ ...f, [name]: value }));

  // Songs copied from chord sites have chords on their own line above the lyrics;
  // they're converted to ChordPro as they're pasted.
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text/plain");
    if (!pasted || looksLikeChordPro(pasted)) return;
    event.preventDefault();
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const converted = convertToChordPro(pasted);
    set("content", value.slice(0, selectionStart) + converted + value.slice(selectionEnd));
  };

  const convertAll = () => {
    const converted = convertToChordPro(fields.content, { force: true });
    if (converted !== fields.content.trim()) {
      set("content", converted);
      setNotice("Converted the chord lines into inline chords.");
    } else if (songChords(parsed).length > 0) {
      setNotice("Nothing left to convert: the chords are already inline. Check Preview.");
    } else {
      setNotice(
        "No chord lines found. Each chord line needs to sit directly above its lyric line.",
      );
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // Errors show below the text box from save.error.
    const saved = await save
      .mutateAsync({
        id: song?.id,
        fields: {
          ...fields,
          title: fields.title.trim(),
          artist: fields.artist.trim(),
          key: fields.key.trim() || keyGuess,
        },
      })
      .catch(() => null);
    if (!saved) return;
    if (setlist) {
      const added = await addToSetlist
        .mutateAsync({ setlistId: setlist.id, songIds: [saved.id] })
        .then(
          () => true,
          () => false,
        );
      if (added) navigate(`/setlists/${setlist.id}`, { replace: true });
      return;
    }
    navigate(`/songs/${saved.id}`, { replace: true });
  };

  const cancel = () => {
    if (!dirty || confirm("Discard your changes?")) navigate(backTo);
  };

  const destroy = async () => {
    if (!song || !confirm(`Delete “${song.title}”? It will also leave any setlists.`)) return;
    const deleted = await remove.mutateAsync(song.id).then(
      () => true,
      () => false,
    );
    if (deleted) navigate("/", { replace: true });
  };

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-6"
    >
      <header className="mb-4 flex items-center gap-2">
        <button type="button" onClick={cancel} className={`${iconButton} -ml-3`} aria-label="Back">
          <ChevronLeft className="size-6" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{song ? "Edit song" : "New song"}</h1>
          {setlist && (
            <p className="truncate text-stone-500 dark:text-stone-400">
              Will be added to {setlist.name}
            </p>
          )}
        </div>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-[2fr_2fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-1">
          <label className={label} htmlFor="title">
            Title
          </label>
          <input
            id="title"
            className={field}
            value={fields.title}
            onChange={(e) => set("title", e.target.value)}
            required
            maxLength={300}
          />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className={label} htmlFor="artist">
            Artist
          </label>
          <input
            id="artist"
            className={field}
            value={fields.artist}
            onChange={(e) => set("artist", e.target.value)}
            maxLength={300}
          />
        </div>
        <div>
          <label className={label} htmlFor="key">
            Key
          </label>
          <input
            id="key"
            className={field}
            value={fields.key}
            onChange={(e) => set("key", e.target.value)}
            placeholder={keyGuess}
            maxLength={12}
          />
        </div>
        <div>
          <label className={label} htmlFor="capo">
            Capo
          </label>
          <select
            id="capo"
            className={field}
            value={fields.capo}
            onChange={(e) => set("capo", Number(e.target.value))}
          >
            {Array.from({ length: 13 }, (_, fret) => (
              <option key={fret} value={fret}>
                {fret === 0 ? "None" : fret}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          <button
            type="button"
            onClick={() => setPreview(false)}
            className={`${secondaryButton} ${!preview ? "border-amber-500!" : ""}`}
            aria-pressed={!preview}
          >
            <Pencil className="size-4" aria-hidden /> Edit
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            className={`${secondaryButton} ${preview ? "border-amber-500!" : ""}`}
            aria-pressed={preview}
          >
            <Eye className="size-4" aria-hidden /> Preview
          </button>
        </div>
        {!preview && (
          <button
            type="button"
            onClick={convertAll}
            className={secondaryButton}
            title="Turn chords written on the line above the lyrics into inline chords"
          >
            <Wand2 className="size-4" aria-hidden /> Convert
          </button>
        )}
      </div>

      {preview ? (
        <div className="min-h-96 flex-1 rounded-lg border border-stone-200 p-4 text-lg dark:border-stone-800">
          {fields.content.trim() ? (
            <SongSheet song={parsed} />
          ) : (
            <p className="text-stone-500">Nothing to preview yet.</p>
          )}
        </div>
      ) : (
        <textarea
          className={`${field} min-h-96 flex-1 font-mono text-base leading-relaxed`}
          value={fields.content}
          onChange={(e) => {
            set("content", e.target.value);
            setNotice(null);
          }}
          onPaste={onPaste}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={
            "Paste a song from any chord site; chords above the lyrics are converted automatically.\n\n" +
            "Or write ChordPro: [G]Take me down to the [D]paradise city\n" +
            "{comment: Chorus}"
          }
        />
      )}

      {notice && !preview && (
        <p className="mt-2 text-stone-500 dark:text-stone-400" role="status">
          {notice}
        </p>
      )}

      {(save.error || remove.error || addToSetlist.error) && (
        <p className="mt-3 text-red-600 dark:text-red-400">
          {(save.error ?? remove.error ?? addToSetlist.error)?.message}
        </p>
      )}

      {song && (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={destroy}
            className={dangerButton}
            disabled={remove.isPending}
          >
            <Trash2 className="size-4" aria-hidden /> Delete song
          </button>
        </div>
      )}
    </form>
  );
}
