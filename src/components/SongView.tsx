import {
  AudioLines,
  Pause,
  Play,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { AudioPlayer, type AudioLink } from "@/components/AudioPlayer";
import { HeaderTitle } from "@/components/AppHeader";
import { ChordRail } from "@/components/ChordRail";
import { IntroBadge, SingerBadge } from "@/components/IntroBadge";
import { YouTubePlayer } from "@/components/YouTubePlayer";
import { SongSheet } from "@/components/SongSheet";
import { useAudioFollow } from "@/hooks/useAudioFollow";
import { SCROLL_SPEEDS, useAutoScroll } from "@/hooks/useAutoScroll";
import { useOnline } from "@/hooks/useOnline";
import { useStoredState } from "@/hooks/useStoredState";
import { useWakeLock } from "@/hooks/useWakeLock";
import { CapoPicker, KeyPicker, SpeedPicker } from "@/components/PlayPickers";
import { Popover } from "@/components/Popover";
import { guessKey, lyricsOnly, parseChordPro, songChords, transposeSong } from "@/lib/chordpro";
import { transposeChord } from "@/lib/chords";
import { saveSongAudio } from "@/lib/audio";
import { MAX_SYNC_POINTS, readSyncPoints, sortSyncPoints, type SyncPoint } from "@/lib/audioSync";
import type { SongRow } from "@/lib/database.types";
import { ordinalFret } from "@/lib/frets";
import { nearest } from "@/lib/keys";
import type { PlaySettings } from "@/lib/songs";
import { parseYouTube } from "@/lib/youtube";

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 27, 30, 34];

interface SongViewProps {
  song: Pick<SongRow, "title" | "artist" | "key" | "capo" | "transpose" | "content"> &
    Partial<
      Pick<
        SongRow,
        | "youtube_url"
        | "chart_capo"
        | "intro"
        | "singer"
        | "audio_path"
        | "audio_transpose"
        | "audio_sync"
      >
    >;
  /** Saves a new key (transpose) or capo for the song. */
  onPlaySettingsChange: (settings: PlaySettings) => void;
  /** At the end of the bottom toolbar: the ⋯ menu, which takes over the view's switches. */
  actions?: (controls: SongViewControls) => ReactNode;
  /** Shown below the song, e.g. a link to the next song in a setlist. */
  footer?: ReactNode;
  /** In a setlist: a pedal press past the end of the song goes to the next one. */
  onNext?: () => void;
  /** In a setlist: a pedal press back from the top goes to the previous song. */
  onPrevious?: () => void;
  /** Saves new marks syncing the page to the audio; only for the song's owner. */
  onSyncSave?: (points: SyncPoint[]) => Promise<unknown>;
}

/** Marking lines to sync the page to the audio, until it's saved or cancelled. */
interface Marking {
  /** Where in the audio marking started: marks from there on are replaced. */
  from: number;
  /** The song's marks before that point, which stay. */
  kept: SyncPoint[];
  /** Marks made now, in the order they were made, so Undo takes the last one off. */
  added: SyncPoint[];
  saving: boolean;
  error: string;
}

/** Something the song's ⋯ menu switches on and off. */
export interface Toggle {
  on: boolean;
  toggle: () => void;
}

/** What the song's ⋯ menu controls about how the song is shown and heard. */
export interface SongViewControls {
  /** Lyrics only: no chords, chord diagrams, key or capo. Remembered on the device. */
  lyricMode: Toggle;
  /** The chord diagrams column; none in lyric mode or for a song without chords. */
  chordDiagrams?: Toggle;
  /** The audio player, when the song has audio. */
  audio?: Toggle;
  /** The band on the line being played, when the audio has sync marks. Remembered on the device. */
  lineHighlight?: Toggle;
  /** The YouTube player, when the song has a video; disabled offline. */
  youtube?: Toggle & { disabled: boolean };
}

export function SongView({
  song,
  onPlaySettingsChange,
  actions,
  footer,
  onNext,
  onPrevious,
  onSyncSave,
}: SongViewProps) {
  const { transpose, capo } = song;
  // Missing until the chart_capo migration has run.
  const chartCapo = song.chart_capo ?? 0;
  const [picker, setPicker] = useState<{
    kind: "key" | "capo" | "speed";
    anchor: HTMLElement;
  } | null>(null);
  const closePicker = useCallback(() => setPicker(null), []);
  const openPicker = (kind: "key" | "capo" | "speed", anchor: HTMLElement) =>
    setPicker((current) => (current?.kind === kind ? null : { kind, anchor }));
  const [fontStep, setFontStep] = useStoredState("fontStep", 4);
  const [showChords, setShowChords] = useStoredState("showChords", true);
  const [lyricsOnlyOn, setLyricsOnly] = useStoredState("lyricMode", false);
  const [speed, setSpeed] = useStoredState("scrollSpeed", 3);
  const [playing, setPlaying] = useState(false);
  const video = useMemo(() => parseYouTube(song.youtube_url ?? ""), [song.youtube_url]);
  const [listening, setListening] = useState(false);
  const audioPath = song.audio_path ?? "";
  const [hearing, setHearing] = useState(false);
  const online = useOnline();
  // The recording, once it's ready to play: the page can follow it.
  const [audio, setAudio] = useState<AudioLink | null>(null);
  const [followAudio, setFollowAudio] = useStoredState("followAudio", true);
  const [highlightLine, setHighlightLine] = useStoredState("highlightLine", true);
  const [marking, setMarking] = useState<Marking | null>(null);
  const syncPoints = useMemo(() => readSyncPoints(song.audio_sync), [song.audio_sync]);
  const sheet = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLDivElement>(null);

  // A song's recording is saved on the device the first time the song is opened
  // online, so it plays at a gig with no connection.
  useEffect(() => {
    if (audioPath && online) void saveSongAudio([audioPath]);
  }, [audioPath, online]);

  useWakeLock();
  useAutoScroll(
    playing,
    speed,
    useCallback(() => setPlaying(false), [setPlaying]),
  );
  useAudioFollow(audio, {
    scroll: followAudio && !marking,
    // While marking, the marks themselves show on the lines instead.
    highlight: highlightLine && !marking,
    points: syncPoints,
    sheet,
    marker: highlight,
  });
  const toggleAudio = audio?.toggle;
  usePedalKeys(
    useCallback(
      () => (toggleAudio ? toggleAudio() : setPlaying((p) => !p)),
      [toggleAudio, setPlaying],
    ),
    onNext,
    onPrevious,
  );

  // With the audio open, the page goes at the audio's pace instead of a set speed.
  const linkAudio = useCallback(
    (link: AudioLink | null) => {
      setAudio(link);
      if (link) setPlaying(false);
    },
    [setPlaying],
  );
  const closeAudio = () => {
    // A song with marks keeps its audio loaded for the toolbar: closing still stops it.
    if (audio?.playing) audio.toggle();
    setHearing(false);
    setMarking(null);
  };
  const startMarking = () => {
    if (!audio) return;
    const from = audio.player.currentTime;
    setMarking({
      from,
      kept: syncPoints.filter((p) => p.t < from - 0.05),
      added: [],
      saving: false,
      error: "",
    });
  };
  const markLine = (line: number) => {
    if (!audio) return;
    const t = audio.player.currentTime;
    setMarking((m) => m && { ...m, added: [...m.added, { t, line }], error: "" });
  };
  const marked = useMemo(
    () => (marking ? sortSyncPoints([...marking.kept, ...marking.added]) : syncPoints),
    [marking, syncPoints],
  );
  const markTimes = useMemo(() => {
    const times = new Map<number, string>();
    for (const p of marked) {
      const before = times.get(p.line);
      times.set(p.line, before ? `${before} · ${clock(p.t)}` : clock(p.t));
    }
    return times;
  }, [marked]);
  const saveMarking = async () => {
    if (!marking || !onSyncSave) return;
    setMarking({ ...marking, saving: true, error: "" });
    try {
      await onSyncSave(marked.slice(0, MAX_SYNC_POINTS));
      setMarking(null);
    } catch (e) {
      setMarking({
        ...marking,
        saving: false,
        error: online
          ? `Couldn't save the marks${e instanceof Error && e.message ? `: ${e.message}` : ""}.`
          : "Saving the marks needs a connection.",
      });
    }
  };

  const written = useMemo(() => parseChordPro(song.content), [song.content]);
  // The chords are typed as shapes for the chart's capo. Moving the capo moves the
  // shapes the other way, so the song still sounds the same; a key change moves both.
  const parsed = useMemo(
    () => transposeSong(written, transpose + chartCapo - capo),
    [written, transpose, chartCapo, capo],
  );
  const shown = useMemo(() => (lyricsOnlyOn ? lyricsOnly(parsed) : parsed), [lyricsOnlyOn, parsed]);
  const chords = useMemo(() => songChords(shown), [shown]);
  const shapesKey = guessKey(written);
  const originalKey = song.key || (shapesKey && transposeChord(shapesKey, chartCapo));
  // The key the song sounds in, whatever the capo.
  const key = originalKey && transposeChord(originalKey, transpose);

  const controls: SongViewControls = {
    lyricMode: { on: lyricsOnlyOn, toggle: () => setLyricsOnly((on) => !on) },
    ...(!lyricsOnlyOn &&
      chords.length > 0 && {
        chordDiagrams: { on: showChords, toggle: () => setShowChords((on) => !on) },
      }),
    ...(audioPath && { audio: { on: hearing, toggle: () => setHearing((on) => !on) } }),
    ...(audioPath &&
      syncPoints.length > 0 && {
        lineHighlight: { on: highlightLine, toggle: () => setHighlightLine((on) => !on) },
      }),
    ...(video && {
      youtube: {
        on: listening,
        toggle: () => setListening((on) => !on),
        disabled: !online && !listening,
      },
    }),
  };

  return (
    <div className="pb-28">
      <HeaderTitle
        title={song.title}
        subtitle={song.artist}
        extra={<SingerBadge singer={song.singer} short />}
      />
      {/* Where the title used to be: reminders about the song, when there are any. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-5 pt-4 pb-5 empty:pb-0">
        {lyricsOnlyOn && (
          <button
            type="button"
            onClick={controls.lyricMode.toggle}
            className="flex h-9 items-center gap-2 rounded-full bg-stone-100 px-3.5 text-sm font-semibold hover:bg-stone-200 dark:bg-stone-900 dark:hover:bg-stone-800"
            title="Show the chords again"
          >
            <Type className="size-4 text-stone-500" aria-hidden />
            Lyric mode
            <span className="text-amber-700 dark:text-amber-400">Show chords</span>
          </button>
        )}
        <IntroBadge intro={song.intro} />
      </div>

      <div className="mx-auto flex max-w-6xl items-start gap-3 pr-3">
        <main
          className="min-w-0 flex-1 pl-5"
          style={{ fontSize: FONT_SIZES[fontStep] ?? FONT_SIZES[4] }}
        >
          {/* isolate: the highlight sits behind the lines without going behind the page. */}
          <div ref={sheet} className="relative isolate">
            {/* The line being played in the audio; useAudioFollow moves it. */}
            <div
              ref={highlight}
              aria-hidden
              className="pointer-events-none absolute -inset-x-2.5 top-0 -z-10 rounded-lg bg-amber-500/15 opacity-0 transition-[transform,height,opacity] duration-300 ease-out motion-reduce:transition-none dark:bg-amber-400/15"
            />
            <SongSheet song={shown} {...(marking && { onLineTap: markLine, marks: markTimes })} />
          </div>
          {footer}
        </main>

        {showChords && !lyricsOnlyOn && chords.length > 0 && <ChordRail chords={chords} />}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-2 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {!lyricsOnlyOn && (
            <>
              <Pill label="Key">
                {/* Shows the key being played; tapping it opens the key picker. */}
                <PickerButton
                  open={picker?.kind === "key"}
                  onClick={(e) => openPicker("key", e.currentTarget)}
                  label={key ? `Key ${key}, change key` : "Change key"}
                >
                  {key ? (
                    <>
                      <span className="text-sm font-normal text-stone-600 dark:text-stone-300">
                        Key:
                      </span>
                      <span className="text-chord">{key}</span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-stone-600 dark:text-stone-300">
                      Transpose
                    </span>
                  )}
                  {transpose !== 0 && (
                    <span className="text-xs text-stone-600 tabular-nums dark:text-stone-300">
                      {transpose > 0 ? `+${transpose}` : transpose}
                    </span>
                  )}
                </PickerButton>
              </Pill>
              <Pill label="Capo">
                <PickerButton
                  open={picker?.kind === "capo"}
                  onClick={(e) => openPicker("capo", e.currentTarget)}
                  label={
                    capo > 0 ? `Capo on the ${ordinalFret(capo)} fret, change capo` : "Add capo"
                  }
                >
                  {capo > 0 ? (
                    <>
                      <span className="text-sm font-normal text-stone-600 dark:text-stone-300">
                        Capo:
                      </span>
                      <span className="text-amber-700 dark:text-amber-400">
                        {ordinalFret(capo)} fret
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-stone-600 dark:text-stone-300">
                      No capo
                    </span>
                  )}
                </PickerButton>
              </Pill>
            </>
          )}

          <Pill label="Text size">
            <TextButton
              label="Smaller text"
              onClick={() => setFontStep((s) => Math.max(0, s - 1))}
              disabled={fontStep === 0}
              className="text-sm"
            />
            <TextButton
              label="Larger text"
              onClick={() => setFontStep((s) => Math.min(FONT_SIZES.length - 1, s + 1))}
              disabled={fontStep === FONT_SIZES.length - 1}
              className="text-xl"
            />
          </Pill>

          {audio ? (
            // The audio sets the pace: play it here, and choose whether the page follows.
            <Pill label="Audio">
              <IconButton
                icon={audio.playing ? Pause : Play}
                label={audio.playing ? "Pause audio" : "Play audio"}
                onClick={audio.toggle}
                active={audio.playing}
              />
              <button
                type="button"
                onClick={() => setFollowAudio((on) => !on)}
                aria-pressed={followAudio}
                title={
                  followAudio
                    ? "The page scrolls with the audio; tap to stop"
                    : "Scroll the page with the audio"
                }
                className="flex h-10 items-center justify-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-sm font-semibold whitespace-nowrap hover:bg-stone-200 dark:hover:bg-stone-800"
              >
                <AudioLines
                  className={`size-4 ${followAudio ? "text-amber-600 dark:text-amber-400" : "text-stone-400"}`}
                  aria-hidden
                />
                <span
                  className={followAudio ? "" : "font-normal text-stone-600 dark:text-stone-300"}
                >
                  {followAudio ? "Following audio" : "Not following"}
                </span>
              </button>
              {/* Silent, the page still keeps the recording's time: play along without it. */}
              <IconButton
                icon={audio.muted ? VolumeX : Volume2}
                label={audio.muted ? "Turn the audio's sound on" : "Play without sound"}
                onClick={audio.toggleMute}
              />
            </Pill>
          ) : (
            <Pill label="Auto-scroll">
              <IconButton
                icon={playing ? Pause : Play}
                label={playing ? "Pause scrolling" : "Start scrolling"}
                onClick={() => setPlaying((p) => !p)}
                active={playing}
              />
              <PickerButton
                open={picker?.kind === "speed"}
                onClick={(e) => openPicker("speed", e.currentTarget)}
                label={`Scroll speed ${speed}, change speed`}
                // The play button's own padding already spaces it from the text.
                className="pr-3.5 pl-1.5"
              >
                <span className="text-sm font-normal text-stone-600 dark:text-stone-300">
                  Speed:
                </span>
                <span className="tabular-nums">{speed}</span>
              </PickerButton>
            </Pill>
          )}

          {/* Always on screen, unlike the top of the song, so it's in reach mid-song. */}
          {actions && <Pill label="More">{actions(controls)}</Pill>}
        </div>
      </nav>

      {/* A song with marks follows its audio from the toolbar, window or not. */}
      {audioPath && (hearing || syncPoints.length > 0) && (
        <AudioPlayer
          windowOpen={hearing}
          key={audioPath}
          path={audioPath}
          title={song.title}
          originalKey={originalKey || ""}
          chordSemitones={nearest(transpose)}
          defaultSemitones={song.audio_transpose ?? 0}
          onClose={closeAudio}
          onLink={linkAudio}
          keepExpanded={Boolean(marking)}
          footer={
            onSyncSave && (
              <SyncControls
                marks={syncPoints.length}
                marking={marking}
                ready={Boolean(audio)}
                onStart={startMarking}
                onUndo={() =>
                  setMarking((m) => m && { ...m, added: m.added.slice(0, -1), error: "" })
                }
                onCancel={() => setMarking(null)}
                onSave={saveMarking}
              />
            )
          }
        />
      )}
      {video && listening && (
        <YouTubePlayer video={video} title={song.title} onClose={() => setListening(false)} />
      )}

      {picker?.kind === "key" && (
        <Popover anchor={picker.anchor} placement="above" label="Change key" onClose={closePicker}>
          <KeyPicker
            originalKey={originalKey}
            transpose={transpose}
            onChange={(next) => onPlaySettingsChange({ transpose: next })}
          />
        </Popover>
      )}
      {picker?.kind === "capo" && (
        <Popover anchor={picker.anchor} placement="above" label="Capo" onClose={closePicker}>
          <CapoPicker
            capo={capo}
            soundingKey={key}
            onChange={(next) => onPlaySettingsChange({ capo: next })}
          />
        </Popover>
      )}
      {picker?.kind === "speed" && (
        <Popover
          anchor={picker.anchor}
          placement="above"
          label="Scroll speed"
          onClose={closePicker}
        >
          <SpeedPicker speed={speed} speeds={SCROLL_SPEEDS.length} onChange={setSpeed} />
        </Popover>
      )}
    </div>
  );
}

/**
 * The bottom of the audio window, for the song's owner: how the page is synced to
 * the audio, and marking lines to sync it.
 */
function SyncControls({
  marks,
  marking,
  ready,
  onStart,
  onUndo,
  onCancel,
  onSave,
}: {
  marks: number;
  marking: Marking | null;
  ready: boolean;
  onStart: () => void;
  onUndo: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const textButton =
    "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-200 disabled:opacity-40 dark:text-stone-300 dark:hover:bg-stone-800";

  if (!marking)
    return (
      <div className="mt-2 flex items-center gap-2 border-t border-stone-200 pt-2 dark:border-stone-800">
        <p className="min-w-0 flex-1 text-sm text-stone-500">
          {marks > 0
            ? `Page synced at ${marks} ${marks === 1 ? "line" : "lines"}`
            : "Page not synced yet: it scrolls evenly"}
        </p>
        <button type="button" onClick={onStart} disabled={!ready} className={textButton}>
          <AudioLines className="size-4" aria-hidden /> {marks > 0 ? "Re-mark" : "Mark lines"}
        </button>
      </div>
    );

  const count = marking.added.length;
  return (
    <div className="mt-2 border-t border-stone-200 pt-2 dark:border-stone-800">
      <p className="text-sm">
        <span className="font-semibold">Tap each line as the audio reaches it.</span>{" "}
        <span className="text-stone-500">
          {marking.from > 0.5
            ? `Marks from ${clock(marking.from)} on are replaced.`
            : "Marks made before are replaced."}{" "}
          {count > 0 && `${count} marked.`}
        </span>
      </p>
      {marking.error && (
        <p className="mt-1 text-sm text-red-600 dark:text-red-400" role="alert">
          {marking.error}
        </p>
      )}
      <div className="mt-1 flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={onUndo}
          disabled={count === 0 || marking.saving}
          className={textButton}
        >
          <Undo2 className="size-4" aria-hidden /> Undo
        </button>
        <button type="button" onClick={onCancel} disabled={marking.saving} className={textButton}>
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={marking.saving}
          className="flex h-9 items-center rounded-full bg-amber-500 px-4 text-sm font-semibold text-stone-950 disabled:opacity-50"
        >
          {marking.saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Bluetooth page-turner pedals send arrow or page keys: down/next scroll most of a
 * screen, up/previous scroll back, and space starts or pauses auto-scroll. In a
 * setlist, pressing on at the bottom of a song moves to the next song, and pressing
 * back at the top moves to the previous one.
 */
function usePedalKeys(togglePlaying: () => void, onNext?: () => void, onPrevious?: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      const page = window.innerHeight * 0.75;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const atTop = window.scrollY <= 0;
      const forward = () =>
        atBottom && onNext ? onNext() : window.scrollBy({ top: page, behavior: "smooth" });
      const back = () =>
        atTop && onPrevious ? onPrevious() : window.scrollBy({ top: -page, behavior: "smooth" });
      const actions: Record<string, () => void> = {
        ArrowDown: forward,
        PageDown: forward,
        ArrowRight: forward,
        ArrowUp: back,
        PageUp: back,
        ArrowLeft: back,
        " ": togglePlaying,
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlaying, onNext, onPrevious]);
}

/** A set of related toolbar controls, drawn as one rounded pill. */
function Pill({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-12 items-center rounded-full bg-stone-100 px-1 dark:bg-stone-900"
    >
      {children}
    </div>
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
  active = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex size-10 items-center justify-center rounded-full transition-colors ${
        active
          ? "bg-amber-500 text-stone-950"
          : "text-stone-700 hover:bg-stone-200 active:bg-stone-300 dark:text-stone-300 dark:hover:bg-stone-800 dark:active:bg-stone-700"
      }`}
    >
      <Icon className="size-6" aria-hidden />
    </button>
  );
}

/** A toolbar button showing a setting, like "Key G", that opens its picker. */
function PickerButton({
  open,
  onClick,
  label,
  className = "px-3",
  children,
}: {
  open: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  label: string;
  /** Horizontal padding, e.g. less on the side next to another button. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      className={`flex h-10 items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors ${className} ${
        open ? "bg-stone-200 dark:bg-stone-800" : "hover:bg-stone-200 dark:hover:bg-stone-800"
      }`}
    >
      {/* Centred in the button like the icons beside it; label and value share a baseline. */}
      <span className="flex items-baseline gap-1.5">{children}</span>
    </button>
  );
}

/** A letter "A" drawn small or large: the text size buttons. */
function TextButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  className: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex size-10 items-center justify-center rounded-full font-semibold text-stone-700 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800 ${className}`}
    >
      A
    </button>
  );
}
