import {
  AudioLines,
  ChevronDown,
  Eye,
  FileUp,
  LoaderCircle,
  Mic,
  Minus,
  MonitorPlay,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Users,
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
import { IntroIcon } from "@/components/IntroBadge";
import { useConfirm } from "@/components/ConfirmDialog";
import { SongSheet } from "@/components/SongSheet";
import { dangerButton, primaryButton, secondaryButton } from "@/components/ui";
import { audioFileProblem } from "@/lib/audio";
import { readSyncPoints, remapSyncPoints } from "@/lib/audioSync";
import { guessKey, looksLikeChordPro, parseChordPro, songChords } from "@/lib/chordpro";
import { convertToChordPro } from "@/lib/importer";
import { transposeChord } from "@/lib/chords";
import { INTROS, introFor } from "@/lib/intro";
import { ordinalFret } from "@/lib/frets";
import { keyOptions } from "@/lib/keys";
import { useOwnSetlists } from "@/hooks/useOwned";
import { formatGigDate, useAddToSetlist } from "@/lib/setlists";
import {
  AUDIO_STEM_IDS,
  AUDIO_STEM_LABELS,
  readAudioStems,
  stemIdFromFileName,
  type AudioStemId,
} from "@/lib/stems";
import { isActive, stemsOutdated, useSeparateStems, useStemJob } from "@/lib/stemJobs";
import { parseYouTube, thumbnailUrl, watchUrl } from "@/lib/youtube";
import {
  useDeleteSong,
  useSaveSong,
  useSetSongAudio,
  useSetSongStems,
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
  youtube_url: "",
  intro: "",
  audio_transpose: 0,
  singer: "",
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
  // A recording that couldn't be uploaded when the song was first saved.
  const { state } = useLocation() as { state: { audioError?: string } | null };
  /** A recording to attach on save (a File), to take off (null), or no change (undefined). */
  const [audio, setAudioChange] = useState<File | null | undefined>(undefined);
  const [audioError, setAudioError] = useState(state?.audioError ?? "");
  const { confirm, dialog } = useConfirm();
  const initial: SongFields = song
    ? {
        title: song.title,
        artist: song.artist,
        key: song.key,
        // Missing until the chart_capo migration has run, when charts had no capo of their own.
        chart_capo: song.chart_capo ?? 0,
        content: song.content,
        // Missing until the youtube_url migration has run.
        youtube_url: song.youtube_url ?? "",
        intro: song.intro ?? "",
        // Missing until the audio_transpose migration has run.
        audio_transpose: song.audio_transpose ?? 0,
        // Missing until the singer migration has run.
        singer: song.singer ?? "",
      }
    : EMPTY;
  const [fields, setFields] = useState(initial);
  const [preview, setPreview] = useState(false);
  /** What the last Convert did, until the text changes. */
  const [notice, setNotice] = useState<string | null>(null);

  const parsed = useMemo(() => parseChordPro(fields.content), [fields.content]);
  // The key is the one the song sounds in, so the capo raises the chords' shapes.
  const shapesKey = guessKey(parsed);
  const keyGuess = shapesKey && transposeChord(shapesKey, fields.chart_capo);
  const video = parseYouTube(fields.youtube_url);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial) || audio !== undefined;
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
    if (fields.youtube_url.trim() && !video) return;
    const { youtube_url, intro, audio_transpose, singer, ...rest } = fields;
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
          // Left out while there's none to save or clear, so songs still save on a
          // database without the column yet.
          ...((youtube_url.trim() || song?.youtube_url) && { youtube_url: youtube_url.trim() }),
          ...((intro || song?.intro) && { intro }),
          ...((audio_transpose || song?.audio_transpose) && { audio_transpose }),
          ...((singer.trim() || song?.singer) && { singer: singer.trim() }),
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
  const busy = save.isPending || addToSetlist.isPending || setAudio.isPending;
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
                {fields.chart_capo === 0
                  ? "No capo"
                  : `Capo ${ordinalFret(fields.chart_capo)} fret`}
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

          <IntroField value={fields.intro} onChange={(value) => set("intro", value)} />
          <SingerField value={fields.singer} onChange={(value) => set("singer", value)} />
        </div>

        <div className="mt-4 flex flex-wrap items-start gap-3">
          <YouTubeField
            value={fields.youtube_url}
            onChange={(value) => set("youtube_url", value)}
          />
          <AudioField
            attached={Boolean(song?.audio_path)}
            change={audio}
            onChange={(change) => {
              setAudioChange(change);
              setAudioError("");
            }}
            error={audioError}
            songKey={fields.key.trim() || keyGuess || ""}
            semitones={fields.audio_transpose}
            onSemitonesChange={(value) => set("audio_transpose", value)}
          />
        </div>

        {song && <StemFields song={song} audioPending={audio !== undefined} />}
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
/** Which instrument starts the song alone. */
function IntroField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const found = introFor(value);
  return (
    <label className="relative flex h-11 items-center gap-2 rounded-full border border-stone-300 pl-4 focus-within:border-amber-500 dark:border-stone-700">
      {found ? (
        <IntroIcon
          intro={found.id}
          className="size-5 shrink-0 text-amber-600 dark:text-amber-400"
        />
      ) : (
        <Users className="size-5 shrink-0 text-stone-500" aria-hidden />
      )}
      <span className="text-stone-500 dark:text-stone-400">Starts with</span>
      <select
        className="h-full cursor-pointer appearance-none rounded-r-full bg-transparent pr-10 font-semibold outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Starts with"
      >
        <option value="">The whole band</option>
        {INTROS.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      {/* The browser's own arrow sits against the edge; this one is spaced like the
          rest, over the select so a click on it still opens the list. */}
      <ChevronDown
        className="pointer-events-none absolute right-4 size-4 text-stone-500"
        aria-hidden
      />
    </label>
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
  songKey,
  semitones,
  onSemitonesChange,
}: {
  /** Whether the saved song has a recording. */
  attached: boolean;
  change: File | null | undefined;
  onChange: (change: File | null | undefined) => void;
  error: string;
  /** The key the song (and so the audio) is in, to name the keys it can play in. */
  songKey: string;
  /** The key the audio plays in, as half steps from the song's key. */
  semitones: number;
  onSemitonesChange: (semitones: number) => void;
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
      {has && <AudioKeyField songKey={songKey} value={semitones} onChange={onSemitonesChange} />}
      {(problem || error) && (
        <p className="mt-2 px-4 text-sm text-red-600 dark:text-red-400" role="alert">
          {problem || error}
        </p>
      )}
    </div>
  );
}

/**
 * Experimental Demucs stems. "Separate stems" has the server split the saved
 * recording (see lib/stemJobs); stems can also be uploaded by hand, which saves as
 * soon as a file is chosen. Either way the song must already exist.
 */
function StemFields({ song, audioPending }: { song: Song; audioPending: boolean }) {
  const setStems = useSetSongStems();
  const stems = readAudioStems(song.audio_stems);
  const hasStems = AUDIO_STEM_IDS.some((id) => stems[id]);
  const job = useStemJob(song.id);
  const separate = useSeparateStems();
  const { confirm, dialog } = useConfirm();
  const running = isActive(job.data) || separate.isPending;
  const outdated = stemsOutdated(song, job.data);

  // A failed separation is shown until you leave the editor; once seen, it isn't
  // shown again (a failure while you were away still shows the next time).
  const failedJobId = job.data?.status === "error" ? job.data.id : null;
  const seenKey = `stemFailureSeen:${song.id}`;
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
    if (hasStems) {
      const confirmed = await confirm({
        title: "Replace the stems?",
        message: "The stems attached now are replaced by new ones from the song's recording.",
        confirmLabel: "Separate again",
      });
      if (!confirmed) return;
    }
    separate.reset();
    separate.mutate(song.id);
  };

  const canSeparate = Boolean(song.audio_path) && !audioPending && !running;
  const separateStatus: { text: string; tone: "muted" | "error" | "warn" } | null = separate.error
    ? { text: separate.error.message, tone: "error" }
    : !song.audio_path
      ? { text: "Add a recording above and save the song first.", tone: "muted" }
      : audioPending
        ? { text: "Save the song first, so the new recording is the one separated.", tone: "muted" }
        : job.data?.status === "saving"
          ? { text: "Saving the stems…", tone: "muted" }
          : running
            ? {
                text: "Separating… usually 1–2 minutes. You can leave this page; the stems attach themselves.",
                tone: "muted",
              }
            : showFailure
              ? { text: job.data?.error || "The separation failed. Try again.", tone: "error" }
              : outdated
                ? {
                    text: "These stems are from an older recording. Separate again to match the new one.",
                    tone: "warn",
                  }
                : job.data?.status === "ready" && hasStems
                  ? { text: "Stems ready: open the song, then ⋯ → Stems.", tone: "muted" }
                  : null;
  const [busy, setBusy] = useState<AudioStemId | "all" | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [dragging, setDragging] = useState(false);
  const manyInput = useRef<HTMLInputElement>(null);

  const apply = async (changes: Partial<Record<AudioStemId, File | null>>) => {
    setError("");
    const ids = AUDIO_STEM_IDS.filter((id) => id in changes);
    setBusy(ids.length === 1 ? ids[0]! : "all");
    await setStems.mutateAsync({ song, changes }).then(
      () => undefined,
      (e: unknown) => {
        setError(e instanceof Error ? e.message : "Couldn't update the stems.");
      },
    );
    setBusy(null);
  };

  const pick = (id: AudioStemId, file: File | undefined) => {
    if (!file) return;
    const why = audioFileProblem(file);
    if (why) {
      setError(why);
      return;
    }
    setHint("");
    void apply({ [id]: file });
  };

  const pickMany = (list: FileList | File[] | null) => {
    const files = list ? [...list] : [];
    if (files.length === 0) return;
    const changes: Partial<Record<AudioStemId, File>> = {};
    const unmatched: string[] = [];
    for (const file of files) {
      const why = audioFileProblem(file);
      if (why) {
        setError(`${file.name}: ${why}`);
        continue;
      }
      const id = stemIdFromFileName(file.name);
      if (!id) {
        unmatched.push(file.name);
        continue;
      }
      changes[id] = file;
    }
    const matched = AUDIO_STEM_IDS.filter((id) => changes[id]).map((id) => AUDIO_STEM_LABELS[id]);
    const notes: string[] = [];
    if (matched.length) notes.push(`Uploading ${matched.join(", ")}.`);
    if (unmatched.length)
      notes.push(
        `Skipped ${unmatched.join(", ")} — the filename needs vocals, drums, bass, guitar, piano or other.`,
      );
    if (files.length > 1 && matched.length <= 1)
      notes.push("Tip: in the file dialog, ⌘-click (Mac) or Ctrl-click to select several files.");
    setHint(notes.join(" "));
    setError("");
    if (Object.keys(changes).length) void apply(changes);
  };

  const smallButton =
    "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-200/70 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800";

  return (
    <div
      className={`mt-4 rounded-3xl border border-dashed p-4 dark:border-stone-700 ${
        dragging ? "border-amber-500 bg-amber-50/60 dark:bg-amber-500/10" : "border-stone-300"
      }`}
      onDragEnter={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (busy !== null || running) return;
        pickMany(e.dataTransfer.files);
      }}
    >
      <div className="flex items-start gap-3">
        <SlidersHorizontal className="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-stone-800 dark:text-stone-100">
            Stems <span className="font-normal text-stone-500">(experimental)</span>
          </p>
          <p className="mt-0.5 text-sm text-stone-500">
            Split the recording into vocals, drums, bass, guitar, piano and other, to rehearse with
            your part muted or on its own.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          disabled={!canSeparate}
          onClick={() => void startSeparating()}
          className={primaryButton}
        >
          {running ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <Wand2 className="size-4" aria-hidden />
          )}
          {running ? "Separating…" : hasStems ? "Separate again" : "Separate stems"}
        </button>
        {separateStatus && (
          <p
            className={`min-w-0 flex-1 basis-60 text-sm ${
              separateStatus.tone === "error"
                ? "text-red-600 dark:text-red-400"
                : separateStatus.tone === "warn"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-stone-500"
            }`}
            role={separateStatus.tone === "error" ? "alert" : "status"}
          >
            {separateStatus.text}
          </p>
        )}
      </div>

      <details className="group mt-4">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-stone-600 dark:text-stone-300">
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          Upload stems yourself
        </summary>
        <div className="mt-2 flex flex-wrap items-start gap-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-stone-500">
            From your own Demucs <span className="font-medium">htdemucs_6s</span> run: drop all six
            files here, or add them at once (⌘-click to multi-select). Each row also takes one file.
            Saves immediately.
          </p>
          <input
            ref={manyInput}
            type="file"
            accept="audio/mpeg,audio/mp4,.mp3,.m4a"
            multiple
            className="hidden"
            disabled={busy !== null || running}
            onChange={(e) => {
              pickMany(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={busy !== null || running}
            onClick={() => manyInput.current?.click()}
            className={smallButton}
            title="Select all six Demucs files together (vocals, drums, bass, guitar, piano, other)"
          >
            <Upload className="size-4" aria-hidden />
            {busy === "all" ? "Uploading…" : "Add several"}
          </button>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {AUDIO_STEM_IDS.map((id) => {
            const attached = Boolean(stems[id]);
            const inputId = `stem-${id}`;
            return (
              <li
                key={id}
                className="flex min-h-11 items-center gap-2 rounded-full border border-stone-300 py-1 pr-1 pl-4 dark:border-stone-700"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-700 dark:text-stone-200">
                  {AUDIO_STEM_LABELS[id]}
                  <span className="ml-2 font-normal text-stone-400">
                    {busy === id || (busy === "all" && !attached)
                      ? "Uploading…"
                      : attached
                        ? "Attached"
                        : "Optional"}
                  </span>
                </span>
                <input
                  id={inputId}
                  type="file"
                  accept="audio/mpeg,audio/mp4,.mp3,.m4a"
                  className="hidden"
                  disabled={busy !== null || running}
                  onChange={(e) => {
                    pick(id, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  disabled={busy !== null || running}
                  onClick={() => document.getElementById(inputId)?.click()}
                  className={smallButton}
                >
                  <Upload className="size-4" aria-hidden /> {attached ? "Replace" : "Choose"}
                </button>
                {attached && (
                  <button
                    type="button"
                    disabled={busy !== null || running}
                    onClick={() => void apply({ [id]: null })}
                    className={smallButton}
                    aria-label={`Remove ${AUDIO_STEM_LABELS[id]}`}
                    title={`Remove ${AUDIO_STEM_LABELS[id]}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </details>
      {(error || hint) && (
        <p
          className={`mt-2 px-1 text-sm ${error ? "text-red-600 dark:text-red-400" : "text-stone-500"}`}
          role={error ? "alert" : undefined}
        >
          {error || hint}
        </p>
      )}
      {dialog}
    </div>
  );
}

/** Who leads the singing; optional. */
function SingerField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex h-11 items-center gap-2 rounded-full border border-stone-300 px-4 focus-within:border-amber-500 dark:border-stone-700">
      <Mic className="size-5 shrink-0 text-stone-500" aria-hidden />
      <span className="sr-only">Lead singer</span>
      <input
        className="w-36 bg-transparent outline-none placeholder:text-stone-400 dark:placeholder:text-stone-600"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Singer (optional)"
        maxLength={100}
      />
    </label>
  );
}

/** The key the audio plays in: named keys when the song has a key, half steps otherwise. */
function AudioKeyField({
  songKey,
  value,
  onChange,
}: {
  songKey: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const keys = keyOptions(songKey);
  const offset = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const options =
    keys.length > 0
      ? [...keys]
          .sort((a, b) => a.transpose - b.transpose)
          .map((k) => ({
            value: k.transpose,
            label:
              k.transpose === 0 ? `${k.name} (as recorded)` : `${k.name} (${offset(k.transpose)})`,
          }))
      : Array.from({ length: 12 }, (_, i) => i - 5).map((n) => ({
          value: n,
          label: n === 0 ? "As recorded" : `${offset(n)} half steps`,
        }));
  return (
    <label className="relative mt-2 ml-4 inline-flex h-10 items-center gap-2 rounded-full border border-stone-300 pl-4 focus-within:border-amber-500 dark:border-stone-700">
      <span className="text-sm text-stone-500 dark:text-stone-400">Audio plays in</span>
      <select
        className="h-full cursor-pointer appearance-none rounded-r-full bg-transparent pr-10 font-semibold outline-none"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Key the audio plays in"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-4 size-4 text-stone-500"
        aria-hidden
      />
    </label>
  );
}

function YouTubeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const video = parseYouTube(value);
  const invalid = value.trim() !== "" && !video;
  return (
    <div className="min-w-64 flex-1">
      <label className="flex h-11 items-center gap-2 rounded-full border border-stone-300 px-4 focus-within:border-amber-500 dark:border-stone-700">
        <MonitorPlay className="size-5 shrink-0 text-stone-500" aria-hidden />
        <span className="sr-only">YouTube link</span>
        <input
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-stone-400 dark:placeholder:text-stone-600"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="YouTube link (optional)"
          inputMode="url"
          maxLength={300}
          aria-invalid={invalid}
          aria-describedby={invalid ? "youtube-error" : undefined}
        />
      </label>
      {invalid && (
        <p id="youtube-error" className="mt-2 px-4 text-sm text-red-600 dark:text-red-400">
          That isn't a link to a YouTube video. Copy it from the video's Share button.
        </p>
      )}
      {video && (
        <a
          href={watchUrl(video)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 ml-1 inline-flex items-center gap-3 rounded-xl text-sm text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100"
        >
          <img
            src={thumbnailUrl(video)}
            alt=""
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            className="h-14 w-24 rounded-lg bg-stone-200 object-cover dark:bg-stone-800"
          />
          Check it on YouTube
        </a>
      )}
    </div>
  );
}
