import {
  AudioLines,
  Grid2x2,
  Minus,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  Type,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { AudioPlayer } from "@/components/AudioPlayer";
import { HeaderTitle } from "@/components/AppHeader";
import { ChordDiagram } from "@/components/ChordDiagram";
import { IntroBadge, SingerBadge } from "@/components/IntroBadge";
import { YouTubePlayer } from "@/components/YouTubePlayer";
import { SongSheet } from "@/components/SongSheet";
import { SCROLL_SPEEDS, useAutoScroll } from "@/hooks/useAutoScroll";
import { useOnline } from "@/hooks/useOnline";
import { useStoredState } from "@/hooks/useStoredState";
import { useWakeLock } from "@/hooks/useWakeLock";
import { CapoPicker, KeyPicker } from "@/components/PlayPickers";
import { Popover } from "@/components/Popover";
import { guessKey, lyricsOnly, parseChordPro, songChords, transposeSong } from "@/lib/chordpro";
import { transposeChord } from "@/lib/chords";
import { saveSongAudio } from "@/lib/audio";
import type { SongRow } from "@/lib/database.types";
import { nearest } from "@/lib/keys";
import type { PlaySettings } from "@/lib/songs";
import { parseYouTube } from "@/lib/youtube";

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 27, 30, 34];

interface SongViewProps {
  song: Pick<SongRow, "title" | "artist" | "key" | "capo" | "transpose" | "content"> &
    Partial<
      Pick<
        SongRow,
        "youtube_url" | "chart_capo" | "intro" | "singer" | "audio_path" | "audio_transpose"
      >
    >;
  /** Saves a new key (transpose) or capo for the song. */
  onPlaySettingsChange: (settings: PlaySettings) => void;
  /** At the right of the key and capo, e.g. the song's ⋯ menu, which can switch lyric mode. */
  actions?: (lyricMode: LyricMode) => ReactNode;
  /** Shown below the song, e.g. a link to the next song in a setlist. */
  footer?: ReactNode;
  /** In a setlist: a pedal press past the end of the song goes to the next one. */
  onNext?: () => void;
  /** In a setlist: a pedal press back from the top goes to the previous song. */
  onPrevious?: () => void;
}

/** Lyrics only: no chords, chord diagrams, key or capo. Remembered on the device. */
export interface LyricMode {
  on: boolean;
  toggle: () => void;
}

/** Twelve semitones up or down is the same key, so wrap rather than grow. */
function wrapTranspose(value: number): number {
  return value > 11 ? value - 12 : value < -11 ? value + 12 : value;
}

export function SongView({
  song,
  onPlaySettingsChange,
  actions,
  footer,
  onNext,
  onPrevious,
}: SongViewProps) {
  const { transpose, capo } = song;
  // Missing until the chart_capo migration has run.
  const chartCapo = song.chart_capo ?? 0;
  const setTranspose = (next: number) => onPlaySettingsChange({ transpose: wrapTranspose(next) });
  const [picker, setPicker] = useState<{ kind: "key" | "capo"; anchor: HTMLElement } | null>(null);
  const closePicker = useCallback(() => setPicker(null), []);
  const openPicker = (kind: "key" | "capo", anchor: HTMLElement) =>
    setPicker((current) => (current?.kind === kind ? null : { kind, anchor }));
  const [fontStep, setFontStep] = useStoredState("fontStep", 3);
  const [showChords, setShowChords] = useStoredState("showChords", true);
  const [lyricsOnlyOn, setLyricsOnly] = useStoredState("lyricMode", false);
  const lyricMode: LyricMode = {
    on: lyricsOnlyOn,
    toggle: () => setLyricsOnly((on) => !on),
  };
  const [speed, setSpeed] = useStoredState("scrollSpeed", 3);
  const [playing, setPlaying] = useState(false);
  const video = useMemo(() => parseYouTube(song.youtube_url ?? ""), [song.youtube_url]);
  const [listening, setListening] = useState(false);
  const audioPath = song.audio_path ?? "";
  const [hearing, setHearing] = useState(false);
  const online = useOnline();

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
  usePedalKeys(() => setPlaying((p) => !p), onNext, onPrevious);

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

  return (
    <div className="pb-28">
      <HeaderTitle title={song.title} subtitle={song.artist} />
      {/* Where the title used to be: how the song is played, then the ⋯ menu. */}
      <div className="mx-auto flex max-w-4xl items-center gap-2 px-5 pt-3 pb-5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {lyricsOnlyOn ? (
            <button
              type="button"
              onClick={lyricMode.toggle}
              className="flex h-10 items-center gap-2 rounded-full bg-stone-100 px-4 text-sm font-semibold hover:bg-stone-200 dark:bg-stone-900 dark:hover:bg-stone-800"
              title="Show the chords again"
            >
              <Type className="size-4 text-stone-500" aria-hidden />
              Lyric mode
              <span className="text-amber-700 dark:text-amber-400">Show chords</span>
            </button>
          ) : (
            <>
              <Pill label="Transpose">
                <IconButton
                  icon={Minus}
                  label="Transpose down"
                  onClick={() => setTranspose(transpose - 1)}
                />
                {/* Shows the key being played; tapping it opens the key picker. */}
                <button
                  type="button"
                  onClick={(e) => openPicker("key", e.currentTarget)}
                  aria-expanded={picker?.kind === "key"}
                  aria-label={key ? `Key ${key}, change key` : "Change key"}
                  className={`flex h-10 min-w-24 items-baseline justify-center gap-1.5 rounded-full px-2 pt-2.5 font-semibold whitespace-nowrap transition-colors ${
                    picker?.kind === "key"
                      ? "bg-stone-200 dark:bg-stone-800"
                      : "hover:bg-stone-200 dark:hover:bg-stone-800"
                  }`}
                >
                  {key ? (
                    <>
                      <span className="text-sm font-normal text-stone-500">Key</span>
                      <span className="text-chord">{key}</span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-stone-500">Transpose</span>
                  )}
                  {transpose !== 0 && (
                    <span className="text-xs text-stone-500 tabular-nums">
                      {transpose > 0 ? `+${transpose}` : transpose}
                    </span>
                  )}
                </button>
                <IconButton
                  icon={Plus}
                  label="Transpose up"
                  onClick={() => setTranspose(transpose + 1)}
                />
              </Pill>
              <button
                type="button"
                onClick={(e) => openPicker("capo", e.currentTarget)}
                aria-expanded={picker?.kind === "capo"}
                className={`flex h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors ${
                  capo > 0
                    ? "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                    : "border border-dashed border-stone-300 text-stone-500 hover:border-amber-500 hover:text-amber-700 dark:border-stone-600 dark:text-stone-400 dark:hover:text-amber-300"
                }`}
              >
                {capo > 0 ? `Capo ${capo}` : "Add capo"}
              </button>
            </>
          )}
          <IntroBadge intro={song.intro} />
          <SingerBadge singer={song.singer} />
        </div>
        {actions?.(lyricMode)}
      </div>

      <div className="mx-auto flex max-w-4xl items-start gap-3 pr-3">
        <main
          className="min-w-0 flex-1 pl-5"
          style={{ fontSize: FONT_SIZES[fontStep] ?? FONT_SIZES[3] }}
        >
          <SongSheet song={shown} />
          {footer}
        </main>

        {showChords && !lyricsOnlyOn && chords.length > 0 && (
          <aside
            aria-label="Chords in this song"
            className="sticky top-[calc(var(--header-offset,0px)+0.75rem)] grid max-h-[calc(100dvh-var(--header-offset,0px)-7.5rem)] transition-[top,max-height] duration-200 w-24 shrink-0 gap-4 overflow-y-auto rounded-2xl bg-stone-50 px-2 pt-3 pb-12 sm:w-28 dark:bg-stone-900/70"
            // Fades the last diagrams out above the toolbar instead of cutting them off.
            style={{
              maskImage: "linear-gradient(to bottom, black calc(100% - 3rem), transparent)",
            }}
          >
            {chords.map((chord) => (
              <ChordDiagram key={chord} chord={chord} />
            ))}
          </aside>
        )}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-2 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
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

          <Pill label="Auto-scroll">
            <IconButton
              icon={playing ? Pause : Play}
              label={playing ? "Pause scrolling" : "Start scrolling"}
              onClick={() => setPlaying((p) => !p)}
              active={playing}
            />
            <IconButton
              icon={Minus}
              label="Slower"
              onClick={() => setSpeed((s) => Math.max(1, s - 1))}
            />
            <span className="px-0.5 text-center whitespace-nowrap">
              <span className="text-sm text-stone-500">Speed</span>{" "}
              <span className="font-semibold tabular-nums">{speed}</span>
            </span>
            <IconButton
              icon={Plus}
              label="Faster"
              onClick={() => setSpeed((s) => Math.min(SCROLL_SPEEDS.length, s + 1))}
            />
          </Pill>

          {(audioPath || video) && (
            <Pill label="Listen">
              {audioPath && (
                <ListenButton
                  icon={AudioLines}
                  label="Audio"
                  title="Play the audio, in a key of its own"
                  active={hearing}
                  onClick={() => setHearing((h) => !h)}
                />
              )}
              {video && (
                <ListenButton
                  icon={MonitorPlay}
                  label="YouTube"
                  title={online ? "Play the YouTube video" : "YouTube needs an internet connection"}
                  active={listening}
                  disabled={!online && !listening}
                  onClick={() => setListening((l) => !l)}
                />
              )}
            </Pill>
          )}

          {!lyricsOnlyOn && (
            <Pill label="View">
              <IconButton
                icon={Grid2x2}
                label={showChords ? "Hide chord diagrams" : "Show chord diagrams"}
                onClick={() => setShowChords((s) => !s)}
                active={showChords}
              />
            </Pill>
          )}
        </div>
      </nav>

      {audioPath && hearing && (
        <AudioPlayer
          key={audioPath}
          path={audioPath}
          title={song.title}
          originalKey={originalKey || ""}
          chordSemitones={nearest(transpose)}
          defaultSemitones={song.audio_transpose ?? 0}
          onClose={() => setHearing(false)}
        />
      )}
      {video && listening && (
        <YouTubePlayer video={video} title={song.title} onClose={() => setListening(false)} />
      )}

      {picker?.kind === "key" && (
        <Popover anchor={picker.anchor} placement="below" label="Change key" onClose={closePicker}>
          <KeyPicker
            originalKey={originalKey}
            transpose={transpose}
            onChange={(next) => onPlaySettingsChange({ transpose: next })}
          />
        </Popover>
      )}
      {picker?.kind === "capo" && (
        <Popover anchor={picker.anchor} placement="below" label="Capo" onClose={closePicker}>
          <CapoPicker
            capo={capo}
            soundingKey={key}
            onChange={(next) => onPlaySettingsChange({ capo: next })}
          />
        </Popover>
      )}
    </div>
  );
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
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

/** Opens or closes a player: the recording or the YouTube video. */
function ListenButton({
  icon: Icon,
  label,
  title,
  active,
  disabled = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  title: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={title}
      aria-label={label}
      // Icon only on narrower screens, so the toolbar stays on one line.
      className={`flex h-10 min-w-10 items-center justify-center gap-2 rounded-full px-2.5 font-semibold transition-colors disabled:opacity-40 lg:px-3 ${
        active ? "bg-amber-500 text-stone-950" : "hover:bg-stone-200 dark:hover:bg-stone-800"
      }`}
    >
      <Icon className="size-5" aria-hidden />
      <span className="hidden lg:inline">{label}</span>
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
