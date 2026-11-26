import {
  AudioLines,
  Check,
  Eye,
  FileUp,
  Folder as FolderIcon,
  FolderPlus,
  LoaderCircle,
  Minus,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import { HeaderBack } from "@/components/AppHeader";
import { useConfirm } from "@/components/ConfirmDialog";
import { SongSheet } from "@/components/SongSheet";
import { dangerButton, primaryButton, secondaryButton } from "@/components/ui";
import { audioFileProblem } from "@/lib/audio";
import { readSyncPoints, remapSyncPoints } from "@/lib/audioSync";
import { guessKey, looksLikeChordPro, parseChordPro, songChords } from "@/lib/chordpro";
import { convertToChordPro } from "@/lib/importer";
import { transposeChord } from "@/lib/chords";
import { capoLabel } from "@/lib/capo";
import { useOwnSetlists } from "@/hooks/useOwned";
import { formatGigDate, useAddToSetlist } from "@/lib/setlists";
import { useIsAdmin } from "@/lib/admins";
import {
  folderChanges,
  folderNameProblem,
  useCreateFolder,
  useFolderItems,
  useFolders,
  useToggleFolderSong,
  type Folder,
} from "@/lib/folders";
import { useStoredState } from "@/hooks/useStoredState";
import { AUDIO_STEM_IDS, hasAudioStems, readAudioStems } from "@/lib/stems";
import { isActive, stemsOutdated, useSeparateStems, useStemJob } from "@/lib/stemJobs";
import { checkParts, draftsKey, partDrafts } from "@/lib/medley";
import {
  MAX_BPM,
  MIN_BPM,
  TIME_SIGNATURES,
  readTimeSignature,
  type TimeSignature,
} from "@/lib/click";
import { YouTubePartsField } from "@/components/YouTubePartsField";
import {
  useDeleteSong,
  useSaveSong,
  useSetSongAudio,
  useSong,
  type Song,
  type SongFields,
} from "@/lib/songs";

const EMPTY: SongFields = {
  title: "",
  artist: "",
  key: "",
  chart_capo: 0,
  content: "",
  audio_transpose: 0,
};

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
  // Opened from a setlist's "Add new song": the new song joins that setlist too.
  const [params] = useSearchParams();
  const setlists = useOwnSetlists();
  const setlist = song ? undefined : setlists.data?.find((s) => s.id === params.get("setlist"));
  const remove = useDeleteSong();
  const setAudio = useSetSongAudio();
  const isAdmin = useIsAdmin();
  // A recording (or folders) that couldn't be saved when the song was first saved.
  const { state } = useLocation() as {
    state: { audioError?: string; folderError?: string } | null;
  };
  /** A recording to attach on save (a File), to take off (null), or no change (undefined). */
  const [audio, setAudioChange] = useState<File | null | undefined>(undefined);
  const [audioError, setAudioError] = useState(state?.audioError ?? "");
  // Folders the song is in. Unchanged (null) follows what's saved; a new song starts
  // in the folder open on the Songs tab, if any.
  const folders = useFolders().data ?? [];
  const folderItems = useFolderItems().data ?? [];
  const toggleFolder = useToggleFolderSong();
  const [openFolder] = useStoredState("songFolder", "");
  const savedFolderIds = song
    ? folderItems.filter((i) => i.song_id === song.id).map((i) => i.folder_id)
    : [];
  const [pickedFolders, setPickedFolders] = useState<string[] | null>(() =>
    !song && openFolder ? [openFolder] : null,
  );
  const folderIds = (pickedFolders ?? savedFolderIds).filter((id) =>
    folders.some((f) => f.id === id),
  );
  const folderMoves = folderChanges(savedFolderIds, folderIds);
  const foldersChanged = folderMoves.length > 0;
  const [folderError, setFolderError] = useState(state?.folderError ?? "");
  const { confirm, dialog } = useConfirm();
  const initial: SongFields = song
    ? {
        title: song.title,
        artist: song.artist,
        key: song.key,
        // Missing until the chart_capo migration has run, when charts had no capo of their own.
        chart_capo: song.chart_capo ?? 0,
        content: song.content,
        // Missing until the audio_transpose migration has run.
        audio_transpose: song.audio_transpose ?? 0,
      }
    : EMPTY;
  const [fields, setFields] = useState(initial);
  // The tempo, for the click track. Kept apart from the fields so songs still save on
  // a database without its columns, while it's left alone.
  const initialTempo = {
    bpm: song?.bpm != null ? String(song.bpm) : "",
    signature: readTimeSignature(song?.time_signature),
  };
  const [tempo, setTempo] = useState(initialTempo);
  const tempoChanged =
    tempo.bpm.trim() !== initialTempo.bpm || tempo.signature !== initialTempo.signature;
  const bpm = tempo.bpm.trim() ? Number(tempo.bpm.trim().replace(",", ".")) : null;
  const bpmProblem =
    bpm !== null && !(bpm >= MIN_BPM && bpm <= MAX_BPM)
      ? `Tempo is in beats per minute, from ${MIN_BPM} to ${MAX_BPM}.`
      : "";
  const [preview, setPreview] = useState(false);
  /** What the last Convert did, until the text changes. */
  const [notice, setNotice] = useState<string | null>(null);

  const parsed = useMemo(() => parseChordPro(fields.content), [fields.content]);
  // The key is the one the song sounds in, so the capo raises the chords' shapes.
  const shapesKey = guessKey(parsed);
  const keyGuess = shapesKey && transposeChord(shapesKey, fields.chart_capo);
  // The YouTube video, or a medley's videos, as typed.
  const [parts, setParts] = useState(() => partDrafts(song));
  const [initialParts] = useState(() => draftsKey(parts));
  const checkedParts = checkParts(parts);
  const medley = parts.length > 1;
  // Medleys play from YouTube only (for now): no audio file alongside.
  const hasAudio = audio instanceof File || (Boolean(song?.audio_path) && audio !== null);
  const dirty =
    JSON.stringify(fields) !== JSON.stringify(initial) ||
    draftsKey(parts) !== initialParts ||
    tempoChanged ||
    audio !== undefined ||
    foldersChanged;
  // Opened from a setlist: back there, rather than to the song's own screen.
  const back = params.get("back");
  const returnTo = back?.startsWith("/") && !back.startsWith("//") ? back : null;
  const backTo =
    returnTo ?? (song ? `/songs/${song.id}` : setlist ? `/setlists/${setlist.id}` : "/?tab=songs");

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

  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  // Chord charts saved as PDFs (Planning Center's, for one) lose chord positions
  // when copied as text, so the file itself is read instead.
  const importPdf = async (file: File) => {
    if (fields.content.trim()) {
      const replace = await confirm({
        title: "Replace the song text?",
        message: `The text in the editor is replaced with “${file.name}”.`,
        confirmLabel: "Replace text",
      });
      if (!replace) return;
    }
    setImporting(true);
    setNotice(null);
    try {
      const { importChordPdf } = await import("@/lib/pdfImport");
      const imported = await importChordPdf(file);
      // Details from the PDF only fill fields still empty.
      setFields((f) => ({
        ...f,
        title: f.title || imported.title || "",
        artist: f.artist || imported.artist || "",
        key: f.key || imported.key || "",
        content: imported.content,
      }));
      if (imported.bpm || imported.timeSignature)
        setTempo((t) => ({
          bpm: t.bpm || (imported.bpm ? String(imported.bpm) : ""),
          signature: t.bpm ? t.signature : (imported.timeSignature ?? t.signature),
        }));
      setNotice(`Imported ${imported.title ?? file.name}. Check it in Preview.`);
    } catch (e) {
      setNotice(
        `Couldn't read that PDF: ${e instanceof Error ? e.message : "unknown error"}. You can copy its text and paste it instead.`,
      );
    } finally {
      setImporting(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLTextAreaElement>) => {
    const file = [...event.dataTransfer.files].find((f) => f.type === "application/pdf");
    if (!file) return;
    event.preventDefault();
    void importPdf(file);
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
    // What's wrong shows under each video.
    if (Object.keys(checkedParts.problems).length > 0 || bpmProblem) return;
    const { audio_transpose, ...rest } = fields;
    const youtube = checkedParts.rows;
    // Errors show below the text box from save.error.
    const saved = await save
      .mutateAsync({
        id: song?.id,
        fields: {
          ...rest,
          title: fields.title.trim(),
          artist: fields.artist.trim(),
          key: fields.key.trim() || keyGuess,
          // A new chart capo also moves the capo on the song screen, so the song opens
          // with the chords as typed. Otherwise the capo chosen there stays.
          ...((!song || fields.chart_capo !== initial.chart_capo) && { capo: fields.chart_capo }),
          youtube_parts: youtube,
          // Left out while there's none to save or clear, so songs still save on a
          // database without the column yet.
          ...((audio_transpose || song?.audio_transpose) && { audio_transpose }),
          ...(tempoChanged && {
            bpm: bpm === null ? null : Math.round(bpm * 10) / 10,
            time_signature: tempo.signature,
          }),
          // Marks syncing the page to the audio move with their lines.
          ...(song?.audio_sync?.length &&
            fields.content !== song.content && {
              audio_sync: remapSyncPoints(
                song.content,
                fields.content,
                readSyncPoints(song.audio_sync),
              ),
            }),
        },
      })
      .catch(() => null);
    if (!saved) return;
    if (audio !== undefined) {
      setAudioError("");
      const attached = await setAudio.mutateAsync({ song: saved, file: audio }).then(
        () => true,
        (e: unknown) => {
          const message = `The song is saved, but the audio couldn't be ${
            audio ? "uploaded" : "removed"
          }: ${e instanceof Error ? e.message : "unknown error"}. Try again.`;
          // A new song now exists: carry on editing it there.
          if (song) setAudioError(message);
          else
            navigate(`/songs/${saved.id}/edit`, { replace: true, state: { audioError: message } });
          return false;
        },
      );
      if (!attached) return;
    }
    if (foldersChanged) {
      setFolderError("");
      const filed = await (async () => {
        for (const change of folderMoves)
          await toggleFolder.mutateAsync({ ...change, songId: saved.id });
      })().then(
        () => true,
        (e: unknown) => {
          const message = `The song is saved, but its folders couldn't be updated: ${
            e instanceof Error ? e.message : "unknown error"
          }. Try again.`;
          if (song) setFolderError(message);
          else
            navigate(`/songs/${saved.id}/edit`, { replace: true, state: { folderError: message } });
          return false;
        },
      );
      if (!filed) return;
    }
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
    navigate(returnTo ?? `/songs/${saved.id}`, { replace: true });
  };

  const cancel = async () => {
    const leave =
      !dirty ||
      (await confirm({
        title: "Discard your changes?",
        message: song
          ? `Your edits to “${song.title}” won't be saved.`
          : "This song hasn't been saved yet.",
        confirmLabel: "Discard changes",
        destructive: true,
      }));
    if (leave) navigate(backTo);
  };

  const destroy = async () => {
    if (
      !song ||
      !(await confirm({
        title: `Delete “${song.title}”?`,
        message: "It's removed from your library and from any setlists it's in.",
        confirmLabel: "Delete song",
        destructive: true,
      }))
    )
      return;
    const deleted = await remove.mutateAsync(song.id).then(
      () => true,
      () => false,
    );
    if (deleted) navigate("/?tab=songs", { replace: true });
  };

  const saveLabel = setlist ? `Add to ${setlist.name}` : song ? "Save changes" : "Save song";
  const busy =
    save.isPending || addToSetlist.isPending || setAudio.isPending || toggleFolder.isPending;
  const error = save.error ?? remove.error ?? addToSetlist.error;

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex min-h-[calc(100dvh-4.2rem)] max-w-6xl flex-col px-5 pt-4 pb-28"
    >
      <header className="mb-8 flex items-center gap-2">
        <HeaderBack onClick={cancel} label={song?.title ?? setlist?.name ?? "Songs"} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold">{song ? "Edit song" : "New song"}</h1>
          {setlist && (
            <p className="truncate text-sm text-stone-500 dark:text-stone-400">
              Adding to {setlist.name}, {formatGigDate(setlist.gig_date)}
            </p>
          )}
        </div>
      </header>

      {/* Title and artist sit where they will on the song screen, at the same size. */}
      <div className="mb-6">
        <input
          className="w-full bg-transparent text-3xl font-bold outline-none placeholder:text-stone-300 dark:placeholder:text-stone-700"
          value={fields.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Song title"
          aria-label="Title"
          required
          maxLength={300}
          autoFocus={!song}
        />
        <input
          className="mt-1 w-full bg-transparent text-lg text-stone-600 outline-none placeholder:text-stone-300 dark:text-stone-300 dark:placeholder:text-stone-700"
          value={fields.artist}
          onChange={(e) => set("artist", e.target.value)}
          placeholder="Artist"
          aria-label="Artist"
          maxLength={300}
        />

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex h-11 items-center gap-2 rounded-full border border-stone-300 pr-1 pl-4 focus-within:border-amber-500 dark:border-stone-700">
            <span className="text-stone-500 dark:text-stone-400">Key</span>
            <input
              className="text-chord w-16 bg-transparent font-bold outline-none placeholder:font-semibold placeholder:text-amber-700/40 dark:placeholder:text-amber-300/40"
              value={fields.key}
              onChange={(e) => set("key", e.target.value)}
              placeholder={keyGuess || "auto"}
              aria-label="Key"
              title={
                keyGuess && !fields.key ? `Guessed from the first chord: ${keyGuess}` : undefined
              }
              maxLength={12}
            />
          </label>

          {/* The tempo and time signature, for the click track. */}
          <div className="flex h-11 items-center gap-1 rounded-full border border-stone-300 pr-1.5 pl-4 focus-within:border-amber-500 dark:border-stone-700">
            <input
              className="w-12 bg-transparent font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-stone-400 dark:placeholder:text-stone-600"
              value={tempo.bpm}
              onChange={(e) => setTempo((t) => ({ ...t, bpm: e.target.value }))}
              placeholder="—"
              inputMode="decimal"
              aria-label="Tempo, in beats per minute"
              aria-invalid={Boolean(bpmProblem)}
              aria-describedby={bpmProblem ? "bpm-problem" : undefined}
              maxLength={5}
            />
            <span className="text-stone-500 dark:text-stone-400">BPM</span>
            <select
              value={tempo.signature}
              onChange={(e) =>
                setTempo((t) => ({ ...t, signature: e.target.value as TimeSignature }))
              }
              aria-label="Time signature"
              className="ml-1 h-8 rounded-full bg-stone-100 px-2 text-sm font-semibold outline-none dark:bg-stone-800"
            >
              {TIME_SIGNATURES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>

          {/* New songs start without a capo; it can be set on the song screen, or here later. */}
          {song && (
            <div
              role="group"
              aria-label="Capo"
              className="flex h-11 items-center rounded-full border border-stone-300 dark:border-stone-700"
            >
              <button
                type="button"
                onClick={() => set("chart_capo", Math.max(0, fields.chart_capo - 1))}
                disabled={fields.chart_capo === 0}
                className="flex size-11 items-center justify-center rounded-full disabled:opacity-30"
                aria-label="Capo down"
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <span className="min-w-32 text-center tabular-nums" aria-live="polite">
                {capoLabel(fields.key.trim() || keyGuess, fields.chart_capo)}
              </span>
              <button
                type="button"
                onClick={() => set("chart_capo", Math.min(12, fields.chart_capo + 1))}
                disabled={fields.chart_capo === 12}
                className="flex size-11 items-center justify-center rounded-full disabled:opacity-30"
                aria-label="Capo up"
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
        {bpmProblem && (
          <p id="bpm-problem" className="mt-2 px-4 text-sm text-red-600 dark:text-red-400">
            {bpmProblem}
          </p>
        )}

        <div className="mt-4">
          <YouTubePartsField
            parts={parts}
            checked={checkedParts}
            onChange={setParts}
            addBlocked={
              hasAudio
                ? "Medleys play from YouTube for now: remove the audio file to add another video."
                : undefined
            }
          />
        </div>
        {!medley && (
          <div className="mt-3 flex flex-wrap items-start gap-3">
            <AudioField
              attached={Boolean(song?.audio_path)}
              change={audio}
              onChange={(change) => {
                setAudioChange(change);
                setAudioError("");
              }}
              error={audioError}
            />
          </div>
        )}

        <FolderField
          folders={folders}
          value={folderIds}
          onChange={(ids) => {
            setPickedFolders(ids);
            setFolderError("");
          }}
          error={folderError}
        />

        {/* Splitting costs money, so only admins get the button; anyone sees parts a song has. */}
        {!isAdmin
          ? song && hasAudioStems(readAudioStems(song.audio_stems)) && <MixerReady song={song} />
          : (audio instanceof File || (song?.audio_path && audio !== null)) && (
              <MixerFields
                song={song}
                pendingAudio={audio instanceof File ? audio : null}
                // Split attached the chosen recording itself: Save has nothing left to upload.
                onAudioAttached={() => setAudioChange(undefined)}
              />
            )}
      </div>

      <section className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-800">
        <div className="flex items-center gap-2 border-b border-stone-200 bg-stone-50 px-2 py-2 dark:border-stone-800 dark:bg-stone-900">
          <div role="tablist" className="flex rounded-full bg-stone-200/70 p-1 dark:bg-stone-800">
            {(["Edit", "Preview"] as const).map((mode) => {
              const active = (mode === "Preview") === preview;
              return (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPreview(mode === "Preview")}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-white text-stone-900 shadow-sm dark:bg-stone-950 dark:text-stone-100"
                      : "text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                  }`}
                >
                  {mode === "Edit" ? (
                    <Pencil className="size-3.5" aria-hidden />
                  ) : (
                    <Eye className="size-3.5" aria-hidden />
                  )}
                  {mode}
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
          {!preview && (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importPdf(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={importing}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-stone-600 hover:bg-stone-200/70 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800"
                title="Read a chord chart PDF, such as one downloaded from Planning Center"
              >
                <FileUp className="size-4" aria-hidden /> {importing ? "Reading…" : "Import PDF"}
              </button>
            </>
          )}
          {!preview && fields.content.trim() && (
            <button
              type="button"
              onClick={convertAll}
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-stone-600 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800"
              title="Move chords written on the line above the lyrics into place"
            >
              <Wand2 className="size-4" aria-hidden /> Convert
            </button>
          )}
        </div>

        {preview ? (
          <div className="min-h-[28rem] flex-1 p-5 text-lg">
            {fields.content.trim() ? (
              <SongSheet song={parsed} />
            ) : (
              <p className="text-stone-500">Paste the song in Edit first, then check it here.</p>
            )}
          </div>
        ) : (
          <div className="relative flex min-h-[28rem] flex-1">
            <textarea
              className="w-full flex-1 resize-none bg-transparent p-5 font-mono text-[15px] leading-7 outline-none"
              value={fields.content}
              onChange={(e) => {
                set("content", e.target.value);
                setNotice(null);
              }}
              onPaste={onPaste}
              onDrop={onDrop}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Lyrics and chords"
            />
            {!fields.content && <PasteHint />}
          </div>
        )}

        {notice && !preview && (
          <p
            className="border-t border-stone-200 px-5 py-3 text-sm text-stone-600 dark:border-stone-800 dark:text-stone-300"
            role="status"
          >
            {notice}
          </p>
        )}
      </section>

      {error && <p className="mt-3 text-red-600 dark:text-red-400">{error.message}</p>}

      {/* Actions live at the bottom, in thumb reach on a tablet. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {song && (
            <button
              type="button"
              onClick={destroy}
              className={`${dangerButton} -ml-4`}
              disabled={remove.isPending}
            >
              <Trash2 className="size-4" aria-hidden /> Delete
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={cancel} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={`${primaryButton} min-w-0`} disabled={busy}>
            <span className="truncate">
              {setAudio.isPending ? "Uploading…" : busy ? "Saving…" : saveLabel}
            </span>
          </button>
        </div>
      </div>
      {dialog}
    </form>
  );
}

/**
 * Shown in the empty text box: a faint example of the layout chord sites use, so
 * it's clear what to paste. It disappears with the first character.
 */
function PasteHint() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 p-5 select-none">
      <p className="mb-5 max-w-md text-lg font-semibold text-stone-500 dark:text-stone-400">
        Paste a song from Cifra Club, Ultimate Guitar or any chord site.
      </p>
      <pre className="mb-5 font-mono text-[15px] leading-7 opacity-70">
        <span className="text-chord font-bold">{"G              D"}</span>
        {"\n"}
        <span className="text-stone-400 dark:text-stone-500">Walking down the road tonight</span>
      </pre>
      <p className="max-w-md text-stone-400 dark:text-stone-500">
        Chords written above the lyrics are moved into place as you paste. Have a PDF chart, like
        one from Planning Center? Use Import PDF or drop it here.
      </p>
    </div>
  );
}

/** The song's YouTube video: paste a link, see its thumbnail to check it's the right one. */
/**
 * The folders the song goes in (several allowed), saved with the song. A new
 * folder can be made here, and is ticked straight away.
 */
function FolderField({
  folders,
  value,
  onChange,
  error,
}: {
  folders: Folder[];
  value: string[];
  onChange: (ids: string[]) => void;
  error: string;
}) {
  const create = useCreateFolder();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const createFolder = async () => {
    const why = folderNameProblem(name, folders);
    if (why) return setProblem(why);
    const folder = await create.mutateAsync(name).catch((e: unknown) => {
      setProblem(e instanceof Error ? e.message : "Couldn't make the folder.");
      return null;
    });
    if (!folder) return;
    onChange([...value, folder.id]);
    setName("");
    setNaming(false);
  };

  const chip = (active: boolean) =>
    `flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors ${
      active
        ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
        : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
    }`;

  return (
    <div className="mt-4">
      <div role="group" aria-label="Folders" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 flex items-center gap-1.5 text-sm text-stone-500 dark:text-stone-400">
          <FolderIcon className="size-5" aria-hidden /> Folders
        </span>
        {folders.map((folder) => {
          const inIt = value.includes(folder.id);
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => toggle(folder.id)}
              aria-pressed={inIt}
              className={chip(inIt)}
            >
              {inIt && <Check className="size-4" aria-hidden />}
              {folder.name}
            </button>
          );
        })}
        {naming ? (
          <span className="flex items-center gap-1.5">
            <input
              className="h-9 w-40 rounded-full border border-stone-300 bg-transparent px-3.5 text-sm outline-none focus:border-amber-500 dark:border-stone-700"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setProblem(null);
              }}
              // Enter makes the folder, rather than submitting the whole song.
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void createFolder();
                }
                if (e.key === "Escape") setNaming(false);
              }}
              placeholder="Folder name"
              maxLength={60}
              aria-label="New folder name"
              autoFocus
            />
            <button
              type="button"
              onClick={() => void createFolder()}
              disabled={create.isPending}
              className="h-9 rounded-full bg-amber-500 px-3.5 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
            >
              Add
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setNaming(true)} className={chip(false)}>
            <FolderPlus className="size-4" aria-hidden /> New folder
          </button>
        )}
      </div>
      {(problem || error) && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">
          {problem || error}
        </p>
      )}
    </div>
  );
}

/**
 * A recording to rehearse with, played on the song screen in whatever key the song
 * is set to. Uploaded when the song is saved.
 */
function AudioField({
  attached,
  change,
  onChange,
  error,
}: {
  /** Whether the saved song has a recording. */
  attached: boolean;
  change: File | null | undefined;
  onChange: (change: File | null | undefined) => void;
  error: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const pick = (file: File | undefined) => {
    if (!file) return;
    const why = audioFileProblem(file);
    setProblem(why ?? "");
    if (!why) onChange(file);
  };
  const has = change instanceof File || (attached && change !== null);
  const smallButton =
    "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800";

  return (
    <div className="min-w-64 flex-1">
      <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-3xl border border-stone-300 py-1 pr-1 pl-4 dark:border-stone-700">
        <AudioLines className="size-5 shrink-0 text-stone-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-stone-600 dark:text-stone-300">
          {change instanceof File ? (
            <>
              {change.name}{" "}
              <span className="text-sm text-stone-400">
                ({(change.size / 1024 / 1024).toFixed(1)} MB, uploads on save)
              </span>
            </>
          ) : change === null ? (
            <span className="text-stone-500">The audio is removed when you save</span>
          ) : attached ? (
            "Audio attached"
          ) : (
            <span className="text-stone-400 dark:text-stone-600">Audio, MP3 or M4A (optional)</span>
          )}
        </span>
        <input
          ref={input}
          type="file"
          accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a"
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {change !== undefined && (
          <button type="button" onClick={() => onChange(undefined)} className={smallButton}>
            <Undo2 className="size-4" aria-hidden /> Undo
          </button>
        )}
        <button type="button" onClick={() => input.current?.click()} className={smallButton}>
          <Upload className="size-4" aria-hidden /> {has ? "Replace" : "Choose file"}
        </button>
        {has && (
          <button
            type="button"
            onClick={() => onChange(attached ? null : undefined)}
            className={smallButton}
            aria-label="Remove audio"
            title="Remove audio"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {(problem || error) && (
        <p className="mt-2 px-4 text-sm text-red-600 dark:text-red-400" role="alert">
          {problem || error}
        </p>
      )}
    </div>
  );
}

/** For non-admins: the song has parts, so its Mixer works; splitting isn't offered. */
function MixerReady({ song }: { song: Song }) {
  const outdated = stemsOutdated(song, useStemJob(song.id).data);
  return (
    <div className="mt-4 flex items-start gap-3 rounded-3xl border border-stone-300 p-4 dark:border-stone-700">
      <SlidersHorizontal className="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold text-stone-800 dark:text-stone-100">Mixer</p>
        <p
          className={`mt-0.5 text-sm ${outdated ? "text-amber-700 dark:text-amber-400" : "text-stone-500"}`}
        >
          {outdated
            ? "These parts are from an older recording, so they may not match it."
            : "Parts ready: open the song, then ⋯ → Mixer."}
        </p>
      </div>
    </div>
  );
}

/**
 * The Mixer's parts: "Split into parts" has the server split the song's recording
 * into vocals, drums, bass, guitar, piano and other (see lib/stemJobs). Shown once
 * the song has a recording. Independent of Save: a newly chosen recording is
 * attached on its own first (nothing else in the form is saved), then split.
 * A song that has never been saved has nowhere to attach parts yet.
 */
function MixerFields({
  song,
  pendingAudio,
  onAudioAttached,
}: {
  song?: Song;
  /** A new recording chosen in the form and not saved yet. */
  pendingAudio: File | null;
  onAudioAttached: () => void;
}) {
  const stems = readAudioStems(song?.audio_stems);
  const hasStems = AUDIO_STEM_IDS.some((id) => stems[id]);
  const job = useStemJob(song?.id);
  const separate = useSeparateStems();
  const attach = useSetSongAudio();
  const { confirm, dialog } = useConfirm();
  const running = isActive(job.data) || separate.isPending || attach.isPending;
  const outdated = song && !pendingAudio ? stemsOutdated(song, job.data) : false;

  // A failed separation is shown until you leave the editor; once seen, it isn't
  // shown again (a failure while you were away still shows the next time).
  const failedJobId = job.data?.status === "error" ? job.data.id : null;
  const seenKey = `stemFailureSeen:${song?.id ?? ""}`;
  const [seenFailure] = useState(() => {
    try {
      return localStorage.getItem(seenKey);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!failedJobId) return;
    return () => {
      try {
        localStorage.setItem(seenKey, failedJobId);
      } catch {
        // Not remembered: the message just shows once more.
      }
    };
  }, [seenKey, failedJobId]);
  const showFailure = failedJobId !== null && failedJobId !== seenFailure;

  const startSeparating = async () => {
    if (!song) return;
    if (hasStems) {
      const confirmed = await confirm({
        title: "Replace the parts?",
        message: "The parts there now are replaced by new ones split from the song's recording.",
        confirmLabel: "Split again",
      });
      if (!confirmed) return;
    }
    separate.reset();
    attach.reset();
    if (pendingAudio) {
      const attached = await attach
        .mutateAsync({ song, file: pendingAudio })
        .then(() => true)
        .catch(() => false);
      if (!attached) return;
      onAudioAttached();
    }
    separate.mutate(song.id);
  };

  const status: { text: string; tone: "muted" | "error" | "warn" } | null = attach.error
    ? { text: `Couldn't upload the recording: ${attach.error.message}`, tone: "error" }
    : separate.error
      ? { text: separate.error.message, tone: "error" }
      : !song
        ? { text: "Save the song first, then split its recording into parts.", tone: "muted" }
        : attach.isPending
          ? { text: "Uploading the recording…", tone: "muted" }
          : pendingAudio
            ? {
                text: "Attaches the chosen recording to the song now, then splits it (1–2 minutes).",
                tone: "muted",
              }
            : job.data?.status === "saving"
              ? { text: "Saving the parts…", tone: "muted" }
              : running
                ? {
                    text: "Splitting… usually 1–2 minutes. You can leave this page; the parts attach themselves.",
                    tone: "muted",
                  }
                : showFailure
                  ? { text: job.data?.error || "Splitting failed. Try again.", tone: "error" }
                  : outdated
                    ? {
                        text: "These parts are from an older recording. Split again to match the new one.",
                        tone: "warn",
                      }
                    : hasStems
                      ? { text: "Parts ready: open the song, then ⋯ → Mixer.", tone: "muted" }
                      : null;

  const label = running ? "Splitting…" : hasStems ? "Split again" : "Split into parts";
  const icon = running ? (
    <LoaderCircle className="size-4 animate-spin" aria-hidden />
  ) : (
    <Wand2 className="size-4" aria-hidden />
  );

  return (
    <div className="mt-4 rounded-3xl border border-stone-300 p-4 dark:border-stone-700">
      <div className="flex items-start gap-3">
        <SlidersHorizontal className="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-stone-800 dark:text-stone-100">Mixer</p>
          <p className="mt-0.5 text-sm text-stone-500">
            Split the recording into vocals, drums, bass, guitar, piano and other, to rehearse with
            your part muted or on its own.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          disabled={!song || running}
          onClick={() => void startSeparating()}
          className={primaryButton}
        >
          {icon} {label}
        </button>
        {status && (
          <p
            className={`min-w-0 flex-1 basis-60 text-sm ${
              status.tone === "error"
                ? "text-red-600 dark:text-red-400"
                : status.tone === "warn"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-stone-500"
            }`}
            role={status.tone === "error" ? "alert" : "status"}
          >
            {status.text}
          </p>
        )}
      </div>
      {dialog}
    </div>
  );
}
