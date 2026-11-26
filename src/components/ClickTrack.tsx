import { Minus, Play, Plus, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useStoredState } from "@/hooks/useStoredState";
import {
  ClickEngine,
  DEFAULT_BPM,
  TIME_SIGNATURES,
  beatsPerBar,
  clampBpm,
  fitTaps,
  type Beat,
  type Grid,
  type TimeSignature,
} from "@/lib/click";
import type { TimedPlayer } from "@/lib/audioSync";

/** The click's tempo where the song is now: the song's, or the medley video's own. */
export interface ClickBeat {
  bpm: number | null;
  signature: TimeSignature;
  /** Where a bar starts on the recording's timeline (none with no recording). */
  beatOne: number | null;
  /** In a medley, which video: "video 2". */
  where?: string;
}

export type ClickChange = Partial<Omit<ClickBeat, "where">>;

/** The recording the click follows, when one is playing on the song screen. */
export interface ClickSource {
  player: TimedPlayer | null;
  playing: boolean;
  /** "audio", "video": what it's following, for the card. */
  label: string;
}

/**
 * Runs the click while its card is open: on its own clock, or following `source`
 * on the grids it's given. Returns what the card shows and does.
 */
export function useClickTrack({
  open,
  source,
  grids,
}: {
  open: boolean;
  source: ClickSource | null;
  /** The beat on the source's timeline (or the click's own, with no source). */
  grids: (free: boolean) => Grid[];
}) {
  const [on, setOn] = useState(false);
  // The beat being played, for the beat light alone: the song screen doesn't redraw.
  const [beats] = useState(() => {
    let beat: Beat | null = null;
    const listeners = new Set<() => void>();
    return {
      get: () => beat,
      set: (next: Beat | null) => {
        beat = next;
        listeners.forEach((l) => l());
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  });
  const [volume, setVolume] = useStoredState("clickVolume", 0.8);
  const engine = useRef<ClickEngine | null>(null);
  const freeStart = useRef(0);
  const latest = useRef({ on, source, grids });
  latest.current = { on, source, grids };

  useEffect(() => {
    if (!open) return;
    const click = new ClickEngine(
      () => {
        const { on, source } = latest.current;
        if (source) return { time: source.player?.currentTime ?? 0, playing: on && source.playing };
        return { time: click.now() - freeStart.current, playing: on };
      },
      () => latest.current.grids(!latest.current.source),
      beats.set,
    );
    engine.current = click;
    click.start();
    return () => {
      click.dispose();
      engine.current = null;
      setOn(false);
    };
  }, [open, beats]);

  useEffect(() => engine.current?.setVolume(volume), [volume, open]);

  // A new tempo or beat 1, or another recording: what's queued is redone.
  const gridKey = JSON.stringify(grids(!source));
  const following = Boolean(source);
  useEffect(() => engine.current?.reset(), [gridKey, following]);

  const toggle = useCallback(() => {
    const click = engine.current;
    if (!click) return;
    click.unlock();
    setOn((was) => {
      if (!was) freeStart.current = click.now();
      return !was;
    });
  }, []);

  return {
    on,
    toggle,
    beats,
    volume,
    setVolume,
    /** Taps need the audio running: browsers only start it from a tap. */
    unlock: () => engine.current?.unlock(),
  };
}

/** Taps further apart than this start a new run. */
const TAP_GAP = 2;

/**
 * The click's card: under the audio or YouTube window, or in a window of its own.
 * Tempo, time signature and volume; tapping along sets the tempo and, following a
 * recording, where beat 1 is.
 */
export function ClickCard({
  valueAt,
  onChange,
  source,
  click,
  canSave,
  onClose,
}: {
  /** The tempo at a time on the recording (a medley's videos each have theirs). */
  valueAt: (time: number | null) => ClickBeat;
  onChange: (change: ClickChange, time: number | null) => void;
  source: ClickSource | null;
  click: ReturnType<typeof useClickTrack>;
  /** False for a song shared with you: changes last while it's open. */
  canSave: boolean;
  /** Closes the click; none in its own window, which has its own ✕. */
  onClose?: () => void;
}) {
  // Redrawn on each beat, so a medley's next video shows its own tempo.
  const beat = useSyncExternalStore(click.beats.subscribe, click.beats.get);
  const time = source?.player ? source.player.currentTime : null;
  const value = valueAt(time);
  const change = (next: ClickChange) => onChange(next, time);
  const bpm = value.bpm ?? DEFAULT_BPM;
  const perBar = beatsPerBar(value.signature);
  const taps = useRef<number[]>([]);
  const [tapped, setTapped] = useState(0);

  const tap = () => {
    click.unlock();
    // Following a recording, taps are on its timeline, so they place beat 1 too.
    const now = source?.player ? source.player.currentTime : performance.now() / 1000;
    const last = taps.current.at(-1);
    if (last === undefined || now - last > TAP_GAP || now < last) taps.current = [];
    taps.current.push(now);
    setTapped(taps.current.length);
    const fit = fitTaps(taps.current);
    if (fit) change({ bpm: fit.bpm, ...(source?.player && { beatOne: fit.beatOne }) });
  };
  // A run of taps ends after a pause.
  useEffect(() => {
    if (!tapped) return;
    const timer = setTimeout(() => setTapped(0), TAP_GAP * 1000);
    return () => clearTimeout(timer);
  }, [tapped]);

  const nudge = (seconds: number) =>
    change({ beatOne: Math.max(0, (value.beatOne ?? 0) + seconds) });

  const muted = "text-stone-500 dark:text-stone-400";
  const round =
    "flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800";
  const textButton =
    "flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800";

  const following = source && `the ${source.label}${value.where ? `, ${value.where}` : ""}`;
  const hint = !following
    ? "A steady click"
    : !click.on || source.playing
      ? `Follows ${following}`
      : `Clicks while ${following} plays`;

  return (
    <div onPointerDown={click.unlock}>
      <div className="flex items-start gap-2">
        <BeatLight perBar={perBar} beat={click.on ? beat : null} />
        <div className="min-w-0 flex-1 pl-1 text-sm leading-snug">
          {onClose && <p className="font-semibold">Click</p>}
          <p className={`truncate ${muted}`}>{hint}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the click"
            title="Close the click"
            className="-mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        <div role="group" aria-label="Tempo" className="flex items-center">
          <button
            type="button"
            onClick={() => change({ bpm: clampBpm(Math.round(bpm) - 1) })}
            className={round}
            aria-label="Slower"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <span className="min-w-16 text-center" aria-live="polite">
            <span className="text-lg font-bold tabular-nums">{bpm}</span>{" "}
            <span className={`text-xs ${muted}`}>BPM</span>
          </span>
          <button
            type="button"
            onClick={() => change({ bpm: clampBpm(Math.round(bpm) + 1) })}
            className={round}
            aria-label="Faster"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <select
          value={value.signature}
          onChange={(e) => change({ signature: e.target.value as TimeSignature })}
          aria-label="Time signature"
          className="h-9 rounded-full bg-stone-100 px-3 text-sm font-semibold outline-none dark:bg-stone-800"
        >
          {TIME_SIGNATURES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={tap}
          className="ml-auto flex h-9 min-w-20 items-center justify-center rounded-full bg-stone-100 px-4 text-sm font-semibold hover:bg-stone-200 active:bg-amber-500 active:text-stone-950 dark:bg-stone-800 dark:hover:bg-stone-700"
          title={
            source
              ? "Tap along with the recording, starting on a beat 1"
              : "Tap along to set the tempo"
          }
        >
          {tapped > 0 ? `Tap ${tapped}` : "Tap"}
        </button>
      </div>

      {source && (
        <div className="mt-2 flex items-center gap-1 text-sm">
          <span className={`min-w-0 flex-1 pl-1 ${muted}`}>
            {tapped > 0 && tapped < 3 ? "Keep tapping…" : "Tap from a beat 1 to line it up"}
          </span>
          {/* Fine-tuning where the beat falls, a hundredth of a second at a time. */}
          <button
            type="button"
            onClick={() => nudge(-0.01)}
            className={textButton}
            title="Click a little earlier"
          >
            Earlier
          </button>
          <button
            type="button"
            onClick={() => nudge(0.01)}
            className={textButton}
            title="Click a little later"
          >
            Later
          </button>
        </div>
      )}

      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={click.volume}
          onChange={(e) => click.setVolume(Number(e.target.value))}
          aria-label="Click volume"
          className="min-w-0 flex-1 accent-amber-500"
        />
        <button
          type="button"
          onClick={click.toggle}
          aria-pressed={click.on}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${
            click.on
              ? "bg-amber-500 text-stone-950 hover:bg-amber-400"
              : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white"
          }`}
        >
          {click.on ? (
            <>
              <Square className="size-3.5 fill-current" aria-hidden /> Stop
            </>
          ) : (
            <>
              <Play className="size-4 fill-current" aria-hidden /> {source ? "Click on" : "Start"}
            </>
          )}
        </button>
      </div>
      {!canSave && (
        <p className={`mt-2 pl-1 text-xs ${muted}`}>Only the song's owner can save changes here.</p>
      )}
    </div>
  );
}

/** A dot per beat of the bar, lit on the beat: to see the click when it can't be heard. */
function BeatLight({ perBar, beat }: { perBar: number; beat: Beat | null }) {
  return (
    <div className="mt-1.5 flex shrink-0 items-center gap-1" aria-hidden>
      {Array.from({ length: perBar }, (_, i) => (
        <span
          key={i}
          className={`rounded-full transition-colors duration-75 ${i === 0 ? "size-3.5" : "size-2.5"} ${
            beat?.index === i
              ? i === 0
                ? "bg-amber-500"
                : "bg-stone-700 dark:bg-stone-200"
              : "bg-stone-200 dark:bg-stone-700"
          }`}
        />
      ))}
    </div>
  );
}
