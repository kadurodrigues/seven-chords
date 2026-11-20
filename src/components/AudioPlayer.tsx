import {
  CloudOff,
  Link2,
  LoaderCircle,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { FloatingWindow } from "@/components/FloatingWindow";
import { useStoredState } from "@/hooks/useStoredState";
import { isSongAudioSaved, loadSongAudio } from "@/lib/audio";
import type { AudioLink } from "@/lib/audioSync";
import { transposeChord } from "@/lib/chords";
import { RecordingPlayer } from "@/lib/shiftedPlayer";

export type { AudioLink };

type Status = "loading" | "ready" | "error";

/** Half steps up or down; further than this sounds artificial. */
const MAX_SHIFT = 6;

function unlockAudioSession() {
  // On iPhone and iPad, plays even with the ring switch on silent, like music does.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
}

/**
 * The song's audio in a floating window, with a key of its own: it starts in the
 * key chosen in the editor, can move up or down by half steps at the original
 * tempo, and can match the key the chords are in. A key changed here is remembered
 * for that audio on this device, until the editor's choice changes.
 */
export function AudioPlayer({
  path,
  title,
  originalKey,
  chordSemitones,
  defaultSemitones,
  onClose,
  onLink,
  footer,
  keepExpanded = false,
  windowOpen = true,
}: {
  path: string;
  title: string;
  /** The key it was recorded in, when the song has one. */
  originalKey: string;
  /** How far the chords are moved from the original key, for "Match chords". */
  chordSemitones: number;
  /** The key chosen for the audio in the editor, as half steps from the recorded key. */
  defaultSemitones: number;
  onClose: () => void;
  /** Told about the recording while loading, ready or failed; null when unmounted. */
  onLink?: (link: AudioLink | null) => void;
  /** More controls at the bottom of the window. */
  footer?: ReactNode;
  /** While something in the footer is under way (marking lines): no collapsing. */
  keepExpanded?: boolean;
  /**
   * False keeps the recording loaded and playable from the song's toolbar, with no
   * window: for songs whose page follows the audio.
   */
  windowOpen?: boolean;
}) {
  // What was changed here, and from which editor choice: a new choice starts afresh.
  const [changed, setChanged] = useStoredState<{ from: number; to: number } | null>(
    `audioKey:${path}`,
    null,
  );
  const semitones = changed?.from === defaultSemitones ? changed.to : defaultSemitones;
  const setSemitones = (to: number) => setChanged({ from: defaultSemitones, to });
  const [volume, setVolume] = useStoredState("audioVolume", 1);
  // A bar with just play and the time, out of the song's way; phones start with it.
  const [collapsedChoice, setCollapsed] = useStoredState("audioCollapsed", window.innerWidth < 640);
  const collapsed = collapsedChoice && !keepExpanded;
  const volumeRef = useRef(volume);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [saved, setSaved] = useState(false);
  const [duration, setDuration] = useState(0);
  const player = useRef<RecordingPlayer | null>(null);
  const semitonesRef = useRef(semitones);
  /** Play or seek+play tapped while the file was still loading. */
  const queued = useRef<{ from?: number } | null>(null);

  // Downloads (or reads the saved copy) and prepares the recording. SongView mounts
  // a new player for another song, so this runs once per recording.
  useEffect(() => {
    let cancelled = false;
    loadSongAudio(path)
      .then((blob) =>
        RecordingPlayer.create(blob, semitonesRef.current, {
          onEnd: () => {
            setPlaying(false);
            setTime(0);
          },
          onStateChange: (next) => setPlaying(next),
        }),
      )
      .then((created) => {
        if (cancelled) {
          created.destroy();
          return;
        }
        created.semitones = semitonesRef.current;
        created.volume = volumeRef.current;
        player.current = created;
        setDuration(created.duration);
        setStatus("ready");
        if (queued.current) {
          const pending = queued.current;
          queued.current = null;
          if (pending.from !== undefined) {
            created.seek(pending.from);
            setTime(pending.from);
          }
          created.play();
          setPlaying(true);
        }
        void isSongAudioSaved(path).then((s) => !cancelled && setSaved(s));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        queued.current = null;
        setPlaying(false);
        setError(
          navigator.onLine
            ? `Couldn't play the audio${e instanceof Error && e.message ? `: ${e.message}` : ""}.`
            : "The audio isn't saved on this device yet; it needs a connection the first time.",
        );
        setStatus("error");
      });
    return () => {
      cancelled = true;
      queued.current = null;
      player.current?.destroy();
      player.current = null;
      setPlaying(false);
      setTime(0);
    };
  }, [path]);

  // Follows the key as it changes, even mid-song.
  useEffect(() => {
    semitonesRef.current = semitones;
    if (player.current) player.current.semitones = semitones;
  }, [semitones]);

  useEffect(() => {
    volumeRef.current = volume;
    if (player.current) player.current.volume = volume;
  }, [volume]);

  // The time shown follows playback.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => player.current && setTime(player.current.currentTime), 250);
    return () => clearInterval(timer);
  }, [playing]);

  const toggle = useCallback(() => {
    const p = player.current;
    if (!p) {
      if (status !== "loading") return;
      if (queued.current) {
        queued.current = null;
        setPlaying(false);
      } else {
        unlockAudioSession();
        queued.current = {};
        setPlaying(true);
      }
      return;
    }
    if (p.isPlaying) {
      p.pause();
      setPlaying(false);
    } else {
      unlockAudioSession();
      p.play();
      setPlaying(true);
    }
  }, [status]);

  const playFrom = useCallback(
    (seconds: number) => {
      unlockAudioSession();
      const p = player.current;
      if (!p) {
        if (status !== "loading") return;
        queued.current = { from: seconds };
        setTime(seconds);
        setPlaying(true);
        return;
      }
      p.seek(seconds);
      setTime(seconds);
      if (!p.isPlaying) {
        p.play();
        setPlaying(true);
      }
    },
    [status],
  );

  const muted = volume === 0;
  const toggleMute = useCallback(() => setVolume((v) => (v > 0 ? 0 : 1)), [setVolume]);

  useEffect(() => {
    onLink?.({
      status,
      error: error || undefined,
      player: status === "ready" ? player.current : null,
      playing,
      toggle,
      playFrom,
      muted,
      toggleMute,
    });
  }, [onLink, status, error, playing, toggle, playFrom, muted, toggleMute]);
  useEffect(() => () => onLink?.(null), [onLink]);

  const seek = (seconds: number) => {
    player.current?.seek(seconds);
    setTime(seconds);
  };

  const keyName = originalKey ? transposeChord(originalKey, semitones) : "";
  const offset = semitones > 0 ? `+${semitones}` : `${semitones}`;
  const ready = status === "ready";
  const roundButton =
    "flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800";

  if (!windowOpen) return null;
  return (
    <FloatingWindow
      storageKey="recordingPosition"
      label={`Audio: ${title}`}
      title={title}
      width={380}
      collapsedWidth={300}
      collapsed={collapsed}
      onCollapsedChange={keepExpanded ? undefined : setCollapsed}
      collapsedContent={
        <>
          <button
            type="button"
            onClick={toggle}
            disabled={status === "error"}
            aria-label={playing ? "Pause audio" : "Play audio"}
            title={playing ? "Pause" : "Play"}
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-stone-950 disabled:opacity-50"
          >
            {status === "loading" ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden />
            ) : playing ? (
              <Pause className="size-5" aria-hidden />
            ) : (
              <Play className="size-5" aria-hidden />
            )}
          </button>
          <span className="min-w-0 flex-1 px-2.5 leading-tight">
            <span className="block truncate text-sm font-semibold">{title}</span>
            <span className="block text-xs text-stone-500 tabular-nums">
              {status === "error"
                ? "Couldn't play"
                : `${clock(time)} / ${ready ? clock(duration) : "–:––"}`}
            </span>
          </span>
          {/* How far through: a thin line along the bottom of the bar. */}
          <span
            className="absolute inset-x-0 bottom-0 h-0.5 bg-stone-200 dark:bg-stone-800"
            aria-hidden
          >
            <span
              className="block h-full bg-amber-500"
              style={{ width: `${duration ? (time / duration) * 100 : 0}%` }}
            />
          </span>
        </>
      }
      onClose={onClose}
      closeLabel="Close audio"
      actions={
        ready &&
        !saved && (
          <CloudOff
            className="mr-1 size-4 shrink-0 text-stone-400"
            aria-label="Not saved on this device yet, so it needs a connection"
          />
        )
      }
    >
      {() => (
        <div className="px-3 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              disabled={status === "error"}
              aria-label={playing ? "Pause audio" : "Play audio"}
              title={playing ? "Pause" : "Play"}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber-500 text-stone-950 disabled:opacity-50"
            >
              {status === "loading" ? (
                <LoaderCircle className="size-5 animate-spin" aria-hidden />
              ) : playing ? (
                <Pause className="size-5" aria-hidden />
              ) : (
                <Play className="size-5" aria-hidden />
              )}
            </button>
            {status === "error" ? (
              <p className="min-w-0 flex-1 text-sm text-red-600 dark:text-red-400" role="alert">
                {error}
              </p>
            ) : (
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  value={time}
                  onChange={(e) => seek(Number(e.target.value))}
                  disabled={!ready}
                  aria-label="Position in the audio"
                  className="block w-full accent-amber-500"
                />
                <div className="flex justify-between text-xs text-stone-500 tabular-nums">
                  <span>{clock(time)}</span>
                  <span>{ready ? clock(duration) : "–:––"}</span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => seek(0)}
              disabled={!ready}
              aria-label="Back to the start"
              title="Back to the start"
              className={roundButton}
            >
              <RotateCcw className="size-4" aria-hidden />
            </button>
          </div>

          {/* The recording's own key, apart from the chords' key. */}
          <div className="mt-2 flex items-center gap-2">
            <div
              role="group"
              aria-label="Audio key"
              className="flex h-10 items-center rounded-full bg-stone-100 px-0.5 dark:bg-stone-800"
            >
              <button
                type="button"
                onClick={() => setSemitones(Math.max(-MAX_SHIFT, semitones - 1))}
                disabled={semitones <= -MAX_SHIFT}
                aria-label="Audio down a half step"
                title="Down a half step"
                className={roundButton}
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <span className="flex min-w-24 items-baseline justify-center gap-1.5 px-1 whitespace-nowrap">
                {keyName ? (
                  <>
                    <span className="text-sm text-stone-500">Key</span>
                    <span className="text-chord font-semibold">{keyName}</span>
                    {semitones !== 0 && (
                      <span className="text-xs text-stone-500 tabular-nums">{offset}</span>
                    )}
                  </>
                ) : (
                  <span className="text-sm text-stone-500 tabular-nums">
                    {semitones === 0 ? "Original" : `${offset} half steps`}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setSemitones(Math.min(MAX_SHIFT, semitones + 1))}
                disabled={semitones >= MAX_SHIFT}
                aria-label="Audio up a half step"
                title="Up a half step"
                className={roundButton}
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
            {semitones !== chordSemitones ? (
              <button
                type="button"
                onClick={() => setSemitones(chordSemitones)}
                className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800"
                title="Play the audio in the key the chords are in"
              >
                <Link2 className="size-4" aria-hidden /> Match chords
              </button>
            ) : (
              <span className="px-2 text-sm text-stone-500">Same key as the chords</span>
            )}
          </div>

          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={volume > 0 ? "Mute" : "Unmute"}
              title={volume > 0 ? "Mute" : "Unmute"}
              className={roundButton}
            >
              {volume === 0 ? (
                <VolumeX className="size-4" aria-hidden />
              ) : volume < 0.5 ? (
                <Volume1 className="size-4" aria-hidden />
              ) : (
                <Volume2 className="size-4" aria-hidden />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="min-w-0 flex-1 accent-amber-500"
            />
            <span className="w-10 text-right text-xs text-stone-500 tabular-nums">
              {Math.round(volume * 100)}%
            </span>
          </div>
          {footer}
        </div>
      )}
    </FloatingWindow>
  );
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
