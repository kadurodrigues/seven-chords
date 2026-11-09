import { Pause, Play, Type, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";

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
import { CapoPicker, KeyPicker, SpeedPicker } from "@/components/PlayPickers";
import { Popover } from "@/components/Popover";
import { guessKey, lyricsOnly, parseChordPro, songChords, transposeSong } from "@/lib/chordpro";
import { transposeChord } from "@/lib/chords";
import { saveSongAudio } from "@/lib/audio";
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
        "youtube_url" | "chart_capo" | "intro" | "singer" | "audio_path" | "audio_transpose"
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
  const [fontStep, setFontStep] = useStoredState("fontStep", 3);
  const [showChords, setShowChords] = useStoredState("showChords", true);
  const [lyricsOnlyOn, setLyricsOnly] = useStoredState("lyricMode", false);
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

  const controls: SongViewControls = {
    lyricMode: { on: lyricsOnlyOn, toggle: () => setLyricsOnly((on) => !on) },
    ...(!lyricsOnlyOn &&
      chords.length > 0 && {
        chordDiagrams: { on: showChords, toggle: () => setShowChords((on) => !on) },
      }),
    ...(audioPath && { audio: { on: hearing, toggle: () => setHearing((on) => !on) } }),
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
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-5 pt-4 pb-5 empty:pb-0">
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
                      <span className="text-sm font-normal text-stone-500">Capo</span>
                      <span className="text-amber-700 dark:text-amber-400">
                        {ordinalFret(capo)} fret
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-stone-500">No capo</span>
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
            >
              <span className="text-sm font-normal text-stone-500">Speed</span>
              <span className="tabular-nums">{speed}</span>
            </PickerButton>
          </Pill>

          {/* Always on screen, unlike the top of the song, so it's in reach mid-song. */}
          {actions && <Pill label="More">{actions(controls)}</Pill>}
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

/** A toolbar button showing a setting, like "Key G", that opens its picker. */
function PickerButton({
  open,
  onClick,
  label,
  children,
}: {
  open: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  label: string;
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
      className={`flex h-10 items-baseline justify-center gap-1.5 rounded-full px-3 pt-2.5 font-semibold whitespace-nowrap transition-colors ${
        open ? "bg-stone-200 dark:bg-stone-800" : "hover:bg-stone-200 dark:hover:bg-stone-800"
      }`}
    >
      {children}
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
