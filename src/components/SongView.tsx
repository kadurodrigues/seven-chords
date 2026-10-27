import { Grid2x2, Minus, Moon, Pause, Play, Plus, Sun, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { ChordDiagram } from "@/components/ChordDiagram";
import { SongSheet } from "@/components/SongSheet";
import { SCROLL_SPEEDS, useAutoScroll } from "@/hooks/useAutoScroll";
import { useStoredState } from "@/hooks/useStoredState";
import { useTheme } from "@/hooks/useTheme";
import { useWakeLock } from "@/hooks/useWakeLock";
import { parseChordPro, songChords, transposeSong } from "@/lib/chordpro";
import { transposeChord } from "@/lib/chords";
import type { SongRow } from "@/lib/database.types";

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 27, 30, 34];

interface SongViewProps {
  song: Pick<SongRow, "title" | "artist" | "key" | "capo" | "content">;
  /** Semitones to shift every chord by, kept between -11 and 11. */
  transpose: number;
  onTransposeChange: (transpose: number) => void;
  /** Shown before the title, e.g. a back link. */
  leading?: ReactNode;
  /** Shown after the title, e.g. an edit link. */
  actions?: ReactNode;
  /** Shown below the song, e.g. a link to the next song in a setlist. */
  footer?: ReactNode;
  /** In a setlist: a pedal press past the end of the song goes to the next one. */
  onNext?: () => void;
  /** In a setlist: a pedal press back from the top goes to the previous song. */
  onPrevious?: () => void;
}

/** Twelve semitones up or down is the same key, so wrap rather than grow. */
function wrapTranspose(value: number): number {
  return value > 11 ? value - 12 : value < -11 ? value + 12 : value;
}

export function SongView({
  song,
  transpose,
  onTransposeChange,
  leading,
  actions,
  footer,
  onNext,
  onPrevious,
}: SongViewProps) {
  const setTranspose = (next: number) => onTransposeChange(wrapTranspose(next));
  const [fontStep, setFontStep] = useStoredState("fontStep", 3);
  const [showChords, setShowChords] = useStoredState("showChords", true);
  const [speed, setSpeed] = useStoredState("scrollSpeed", 3);
  const [playing, setPlaying] = useState(false);
  const { theme, toggle: toggleTheme } = useTheme();

  useWakeLock();
  useAutoScroll(
    playing,
    speed,
    useCallback(() => setPlaying(false), []),
  );
  usePedalKeys(() => setPlaying((p) => !p), onNext, onPrevious);

  const parsed = useMemo(
    () => transposeSong(parseChordPro(song.content), transpose),
    [song.content, transpose],
  );
  const chords = useMemo(() => songChords(parsed), [parsed]);
  const key = song.key && transposeChord(song.key, transpose);

  return (
    <div className="pb-28">
      <header className="flex items-start gap-2 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
        {leading}
        <div className="min-w-0 flex-1 pt-1">
          <h1 className="text-3xl leading-tight font-bold">{song.title}</h1>
          {(song.artist || song.capo > 0) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-stone-500 dark:text-stone-400">
              {song.artist}
              {song.capo > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  Capo {song.capo}
                </span>
              )}
            </p>
          )}
        </div>
        {actions}
      </header>

      <div className="flex items-start gap-3 pr-3">
        <main
          className="min-w-0 flex-1 pl-5"
          style={{ fontSize: FONT_SIZES[fontStep] ?? FONT_SIZES[3] }}
        >
          <SongSheet song={parsed} />
          {footer}
        </main>

        {showChords && chords.length > 0 && (
          <aside
            aria-label="Chords in this song"
            className="sticky top-3 grid max-h-[calc(100dvh-7.5rem)] w-24 shrink-0 gap-4 overflow-y-auto rounded-2xl bg-stone-50 px-2 pt-3 pb-12 sm:w-28 dark:bg-stone-900/70"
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
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <Pill label="Transpose">
            <IconButton
              icon={Minus}
              label="Transpose down"
              onClick={() => setTranspose(transpose - 1)}
            />
            {/* Shows the key being played, which is what a musician transposes to. */}
            <button
              type="button"
              onClick={() => setTranspose(0)}
              disabled={transpose === 0}
              className="flex min-w-24 items-baseline justify-center gap-1.5 px-1 font-semibold whitespace-nowrap"
              title={transpose === 0 ? "Original key" : "Back to the original key"}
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

          <Pill label="View">
            <IconButton
              icon={Grid2x2}
              label={showChords ? "Hide chord diagrams" : "Show chord diagrams"}
              onClick={() => setShowChords((s) => !s)}
              active={showChords}
            />
            <IconButton
              icon={theme === "dark" ? Sun : Moon}
              label={theme === "dark" ? "Light mode" : "Dark mode"}
              onClick={toggleTheme}
            />
          </Pill>
        </div>
      </nav>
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
