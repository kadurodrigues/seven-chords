import { Check, Minus, Play, Plus, RefreshCw, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useStoredState } from "@/hooks/useStoredState";
import {
  ClickEngine,
  DEFAULT_BPM,
  TIME_SIGNATURES,
  beatsPerBar,
  clampBpm,
  type Beat,
  type Grid,
  type TimeSignature,
} from "@/lib/click";
import type { TimedPlayer } from "@/lib/audioSync";
import type { DetectedTempo } from "@/lib/tempo";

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
  const freeStart = useRef(0);
  const latest = useRef({ on, source, grids });
  latest.current = { on, source, grids };
  // One for the song screen, so its audio is already running when the card opens.
  const [engine] = useState(() => {
    const click: ClickEngine = new ClickEngine(
      () => {
        const { on, source } = latest.current;
        if (source) return { time: source.player?.currentTime ?? 0, playing: on && source.playing };
        return { time: click.now() - freeStart.current, playing: on };
      },
      () => latest.current.grids(!latest.current.source),
      beats.set,
    );
    return click;
  });
  useEffect(() => () => engine.dispose(), [engine]);

  useEffect(() => {
    if (!open) return;
    engine.start();
    return () => {
      engine.stop();
      setOn(false);
    };
  }, [open, engine]);

  useEffect(() => engine.setVolume(volume), [volume, engine]);

  // A new tempo or beat 1, or another recording: what's queued is redone.
  const gridKey = JSON.stringify(grids(!source));
  const following = Boolean(source);
  useEffect(() => engine.reset(), [gridKey, following, engine]);

  const toggle = useCallback(() => {
    engine.unlock();
    setOn((was) => {
      if (!was) freeStart.current = engine.now();
      return !was;
    });
  }, [engine]);

  return {
    on,
    toggle,
    beats,
    volume,
    setVolume,
    /** Call from a tap: browsers only start audio for one. Opening the card is one. */
    unlock: () => engine.unlock(),
  };
}

/**
 * The click's card: under the audio or YouTube window, or in a window of its own.
 * Tempo, time signature and volume. Sync lines the click up with the recording:
 * an audio file's tempo and beat are found in it; YouTube is pressed on a beat 1.
 */
export function ClickCard({
  valueAt,
  onChange,
  source,
  click,
  canSave,
  onClose,
  detect,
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
  /** Finds the recording's tempo and beat itself: for an audio file, not YouTube. */
  detect?: (perBar: number) => Promise<DetectedTempo | null>;
}) {
  // Redrawn on each beat, so a medley's next video shows its own tempo.
  const beat = useSyncExternalStore(click.beats.subscribe, click.beats.get);
  const time = source?.player ? source.player.currentTime : null;
  const value = valueAt(time);
  const change = (next: ClickChange) => onChange(next, time);
  const bpm = value.bpm ?? DEFAULT_BPM;
  const perBar = beatsPerBar(value.signature);
  const [synced, setSynced] = useState(false);
  const [detecting, setDetecting] = useState(false);
  /** After the tempo was found: offered fixes for its usual misses. */
  const [detected, setDetected] = useState(false);
  const [problem, setProblem] = useState("");
  // An audio file is read for its tempo; YouTube is pressed on a beat 1 while it plays.
  const canSync = detect ? !detecting : Boolean(source?.player && source.playing);

  const sync = async () => {
    if (!source?.player) return;
    click.unlock();
    setProblem("");
    if (detect) {
      setDetecting(true);
      try {
        const found = await detect(perBar);
        if (!found) {
          setProblem("No steady beat found in the audio. Set the tempo with − and +.");
          return;
        }
        change({ bpm: found.bpm, beatOne: found.beatOne });
        setDetected(true);
      } catch {
        setProblem("Couldn't read the audio file.");
        return;
      } finally {
        setDetecting(false);
      }
    } else {
      if (!source.playing) return;
      change({ beatOne: source.player.currentTime });
    }
    if (!click.on) click.toggle();
    setSynced(true);
  };
  useEffect(() => {
    if (!synced) return;
    const timer = setTimeout(() => setSynced(false), 1500);
    return () => clearTimeout(timer);
  }, [synced]);

  const nudge = (seconds: number) =>
    change({ beatOne: Math.max(0, (value.beatOne ?? 0) + seconds) });

  const muted = "text-stone-500 dark:text-stone-400";
  const round =
    "flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800";
  const textButton =
    "flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800";

  return (
    <div onPointerDown={click.unlock}>
      <div className="flex min-h-8 items-start gap-2">
        <BeatLight perBar={perBar} beat={click.on ? beat : null} />
        <div className="flex-1" />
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
      </div>

      {source && (
        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => void sync()}
            disabled={!canSync}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-stone-100 px-4 text-sm font-semibold hover:bg-stone-200 active:bg-amber-500 active:text-stone-950 disabled:opacity-40 disabled:hover:bg-stone-100 dark:bg-stone-800 dark:hover:bg-stone-700 dark:disabled:hover:bg-stone-800"
            title={
              detect
                ? `Find the ${source.label}'s tempo and beat`
                : canSync
                  ? `Press on a beat 1 to line the click up with the ${source.label}`
                  : `Play the ${source.label}, then press on a beat 1`
            }
          >
            {synced ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <RefreshCw className={`size-4 ${detecting ? "animate-spin" : ""}`} aria-hidden />
            )}
            {detecting ? "Syncing…" : synced ? "Synced" : "Sync"}
          </button>
          <div className="flex-1" />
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
      {problem && (
        <p className="mt-2 pl-1 text-sm text-red-600 dark:text-red-400" role="alert">
          {problem}
        </p>
      )}
      {/* Found tempos can be half or double, and the 1 on another beat. */}
      {source && detected && (
        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={() => change({ bpm: clampBpm(bpm / 2) })}
            className={textButton}
            title="Half the tempo"
          >
            ½×
          </button>
          <button
            type="button"
            onClick={() => change({ bpm: clampBpm(bpm * 2) })}
            className={textButton}
            title="Double the tempo"
          >
            2×
          </button>
          <button
            type="button"
            onClick={() => change({ beatOne: (value.beatOne ?? 0) + 60 / bpm })}
            className={textButton}
            title="Make the next beat the 1"
          >
            Move the 1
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
