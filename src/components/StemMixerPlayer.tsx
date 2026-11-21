import {
  AudioLines,
  CloudOff,
  Guitar,
  Link2,
  LoaderCircle,
  MicVocal,
  Minus,
  Pause,
  Piano,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  Drum,
  GuitarElectric,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { FloatingWindow } from "@/components/FloatingWindow";
import { useStoredState } from "@/hooks/useStoredState";
import { isSongAudioSaved, loadSongAudio } from "@/lib/audio";
import type { AudioLink } from "@/lib/audioSync";
import { transposeChord } from "@/lib/chords";
import { canSetVolume, StemMixer, type SyncStats } from "@/lib/stemMixer";
import {
  AUDIO_STEM_IDS,
  AUDIO_STEM_LABELS,
  audioStemPaths,
  type AudioStemId,
  type AudioStems,
} from "@/lib/stems";

/** Half steps up or down; further than this sounds artificial. */
const MAX_SHIFT = 6;

const STEM_ICONS: Record<AudioStemId, LucideIcon> = {
  vocals: MicVocal,
  drums: Drum,
  bass: GuitarElectric,
  guitar: Guitar,
  piano: Piano,
  other: AudioLines,
};

function unlockAudioSession() {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
}

type Status = "loading" | "ready" | "error";

// Temporary: open the app with ?debug=mixer (?debug=off to stop) to show how the
// parts are being kept in sync on this device. Read once when the app starts.
const SHOW_SYNC = (() => {
  try {
    const flag = new URLSearchParams(location.search).get("debug");
    if (flag === "mixer") localStorage.setItem("debugMixer", "1");
    if (flag === "off") localStorage.removeItem("debugMixer");
    return localStorage.getItem("debugMixer") === "1";
  } catch {
    return false;
  }
})();

/**
 * Experimental floating mixer for Demucs stems. Shared playhead, per-stem volume /
 * mute / solo, and “band without me” (mute the stem the player picked as their
 * own, remembered on this device). Pitch shifts the whole mix.
 */
export function StemMixerPlayer({
  stems,
  title,
  originalKey,
  chordSemitones,
  defaultSemitones,
  onClose,
  onLink,
}: {
  stems: AudioStems;
  title: string;
  originalKey: string;
  chordSemitones: number;
  defaultSemitones: number;
  onClose: () => void;
  /** Lets the song page follow the mixer (scrolling, highlight, toolbar), as with AudioPlayer. */
  onLink?: (link: AudioLink | null) => void;
}) {
  const stemKey = audioStemPaths(stems).join("|");
  const [changed, setChanged] = useStoredState<{ from: number; to: number } | null>(
    `stemKey:${stemKey}`,
    null,
  );
  const semitones = changed?.from === defaultSemitones ? changed.to : defaultSemitones;
  const setSemitones = (to: number) => setChanged({ from: defaultSemitones, to });

  const [masterVolume, setMasterVolume] = useStoredState("stemMasterVolume", 1);
  const [stemGains, setStemGains] = useStoredState<Partial<Record<AudioStemId, number>>>(
    `stemGains:${stemKey}`,
    {},
  );
  const [myPart, setMyPart] = useStoredState<AudioStemId>("stemMyPart", "guitar");
  const [collapsed, setCollapsed] = useStoredState("stemMixerCollapsed", window.innerWidth < 640);

  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [saved, setSaved] = useState(false);
  const [levels, setLevels] = useState<Partial<Record<AudioStemId, number>>>({});
  const [mutes, setMutes] = useState<Partial<Record<AudioStemId, boolean>>>({});
  const [solos, setSolos] = useState<Partial<Record<AudioStemId, boolean>>>({});
  const [sync, setSync] = useState<SyncStats | null>(null);

  const mixer = useRef<StemMixer | null>(null);
  const semitonesRef = useRef(semitones);
  const masterRef = useRef(masterVolume);
  const gainsRef = useRef(stemGains);
  const queued = useRef<{ from?: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setError("");

    const paths = Object.fromEntries(
      AUDIO_STEM_IDS.filter((id) => stems[id]).map((id) => [id, stems[id]!]),
    ) as Partial<Record<AudioStemId, string>>;

    void (async () => {
      try {
        const blobs: Partial<Record<AudioStemId, Blob>> = {};
        await Promise.all(
          (Object.entries(paths) as [AudioStemId, string][]).map(async ([id, path]) => {
            blobs[id] = await loadSongAudio(path);
          }),
        );
        if (cancelled) return;
        const created = await StemMixer.create(blobs, {
          onEnd: () => {
            setPlaying(false);
            setTime(0);
          },
          onStateChange: (next) => setPlaying(next),
        });
        if (cancelled) {
          created.destroy();
          return;
        }
        for (const id of created.stemIds) {
          const g = gainsRef.current[id];
          if (g !== undefined) created.setStemGain(id, g);
        }
        created.volume = masterRef.current;
        created.semitones = semitonesRef.current;
        mixer.current = created;
        setDuration(created.duration);
        setLevels(Object.fromEntries(created.stemIds.map((id) => [id, created.getStemGain(id)])));
        setMutes(Object.fromEntries(created.stemIds.map((id) => [id, created.isStemMuted(id)])));
        setSolos(Object.fromEntries(created.stemIds.map((id) => [id, created.isStemSoloed(id)])));
        setStatus("ready");
        const allSaved = await Promise.all(
          Object.values(paths).map((path) => isSongAudioSaved(path)),
        );
        if (!cancelled) setSaved(allSaved.every(Boolean));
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
      } catch (e: unknown) {
        if (cancelled) return;
        queued.current = null;
        setPlaying(false);
        setError(
          navigator.onLine
            ? `Couldn't play the parts${e instanceof Error && e.message ? `: ${e.message}` : ""}.`
            : "The parts aren't saved on this device yet; they need a connection the first time.",
        );
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      queued.current = null;
      mixer.current?.destroy();
      mixer.current = null;
      setPlaying(false);
      setTime(0);
    };
  }, [stemKey, stems]);

  useEffect(() => {
    semitonesRef.current = semitones;
    if (mixer.current) mixer.current.semitones = semitones;
  }, [semitones]);

  useEffect(() => {
    masterRef.current = masterVolume;
    if (mixer.current) mixer.current.volume = masterVolume;
  }, [masterVolume]);

  useEffect(() => {
    gainsRef.current = stemGains;
  }, [stemGains]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const m = mixer.current;
      if (!m) return;
      m.syncDrift();
      setTime(m.currentTime);
      if (SHOW_SYNC) setSync(m.syncStats);
    }, 100);
    return () => clearInterval(timer);
  }, [playing]);

  const toggle = useCallback(() => {
    const m = mixer.current;
    if (!m) {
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
    if (m.isPlaying) {
      m.pause();
      setPlaying(false);
    } else {
      unlockAudioSession();
      m.play();
      setPlaying(true);
    }
  }, [status]);

  const playFrom = useCallback(
    (seconds: number) => {
      unlockAudioSession();
      const m = mixer.current;
      if (!m) {
        if (status !== "loading") return;
        queued.current = { from: seconds };
        setTime(seconds);
        setPlaying(true);
        return;
      }
      m.seek(seconds);
      setTime(seconds);
      if (!m.isPlaying) {
        m.play();
        setPlaying(true);
      }
    },
    [status],
  );

  // The toolbar's "play without sound": the whole mix, leaving each part's mute alone.
  const silent = masterVolume === 0;
  const toggleSilent = useCallback(
    () => setMasterVolume((v) => (v > 0 ? 0 : 1)),
    [setMasterVolume],
  );

  useEffect(() => {
    onLink?.({
      status,
      error: error || undefined,
      player: status === "ready" ? mixer.current : null,
      playing,
      toggle,
      playFrom,
      muted: silent,
      toggleMute: toggleSilent,
    });
  }, [onLink, status, error, playing, toggle, playFrom, silent, toggleSilent]);
  useEffect(() => () => onLink?.(null), [onLink]);

  const seek = (seconds: number) => {
    mixer.current?.seek(seconds);
    setTime(seconds);
  };

  const setGain = (id: AudioStemId, value: number) => {
    mixer.current?.setStemGain(id, value);
    setStemGains((prev) => ({ ...prev, [id]: value }));
    setLevels((prev) => ({ ...prev, [id]: value }));
  };

  const toggleMute = (id: AudioStemId) => {
    const next = !mixer.current?.isStemMuted(id);
    mixer.current?.setStemMuted(id, next);
    setMutes((prev) => ({ ...prev, [id]: next }));
  };

  const toggleSolo = (id: AudioStemId) => {
    const next = !mixer.current?.isStemSoloed(id);
    mixer.current?.setStemSoloed(id, next);
    setSolos((prev) => ({ ...prev, [id]: next }));
  };

  const bandWithoutMe = (part: AudioStemId) => {
    const m = mixer.current;
    if (!m) return;
    m.bandWithout(part);
    setMutes(Object.fromEntries(m.stemIds.map((id) => [id, m.isStemMuted(id)])));
    setSolos(Object.fromEntries(m.stemIds.map((id) => [id, m.isStemSoloed(id)])));
  };

  const resetMix = () => {
    mixer.current?.clearMutesAndSolos();
    const m = mixer.current;
    if (!m) return;
    for (const id of m.stemIds) {
      m.setStemGain(id, 1);
      setStemGains((prev) => ({ ...prev, [id]: 1 }));
    }
    setLevels(Object.fromEntries(m.stemIds.map((id) => [id, 1])));
    setMutes(Object.fromEntries(m.stemIds.map((id) => [id, false])));
    setSolos(Object.fromEntries(m.stemIds.map((id) => [id, false])));
    // A fresh start: every part lined up, in case any had drifted while silent.
    m.regroup();
  };

  const ready = status === "ready";
  const keyName = originalKey ? transposeChord(originalKey, semitones) : "";
  const offset = semitones > 0 ? `+${semitones}` : `${semitones}`;
  const roundButton =
    "flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800";
  const chip =
    "flex h-7 items-center rounded-full px-2.5 text-xs font-semibold disabled:opacity-40";

  const ids = AUDIO_STEM_IDS.filter((id) => stems[id]);
  const mine = ids.includes(myPart) ? myPart : null;

  return (
    <FloatingWindow
      storageKey="stemMixerPosition"
      label={`Mixer: ${title}`}
      title={`${title} · mixer`}
      width={400}
      collapsedWidth={300}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      collapsedContent={
        <>
          <button
            type="button"
            onClick={toggle}
            disabled={status === "error"}
            aria-label={playing ? "Pause mixer" : "Play mixer"}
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
                : `${clock(time)} / ${ready ? clock(duration) : "–:––"} · mixer`}
            </span>
          </span>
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
      closeLabel="Close mixer"
      actions={
        <>
          <SlidersHorizontal className="mr-1 size-4 shrink-0 text-stone-400" aria-hidden />
          {ready && !saved && (
            <CloudOff
              className="mr-1 size-4 shrink-0 text-stone-400"
              aria-label="Not saved on this device yet, so it needs a connection"
            />
          )}
        </>
      }
    >
      {() => (
        <div className="px-3 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              disabled={status === "error"}
              aria-label={playing ? "Pause mixer" : "Play mixer"}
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
                  aria-label="Position in the song"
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
              className={roundButton}
            >
              <RotateCcw className="size-4" aria-hidden />
            </button>
          </div>

          <p className="mt-2 text-xs text-stone-500">
            Experimental · split parts can bleed into each other (guitar may pick up keys).
          </p>
          {SHOW_SYNC && sync && (
            <p className="mt-1 font-mono text-[11px] leading-snug text-emerald-600">
              clock {sync.clock} · sync {sync.settling ? "settling" : "on"} · regroups{" "}
              {sync.regroups} · nudges {sync.rateChanges} · drift ms {sync.drift.join(" ")}
            </p>
          )}

          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={!ready || !mine}
              onClick={() => mine && bandWithoutMe(mine)}
              className={`${chip} bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700`}
              title={
                mine
                  ? `Mute ${AUDIO_STEM_LABELS[mine].toLowerCase()} so you can play along`
                  : "Pick your part first"
              }
            >
              Band without me
            </button>
            <label className="flex h-7 items-center gap-1 rounded-full bg-stone-100 pr-1 pl-2.5 text-xs text-stone-500 dark:bg-stone-800">
              I play
              <select
                value={mine ?? ""}
                onChange={(e) => {
                  const part = e.target.value as AudioStemId;
                  setMyPart(part);
                  // Changing your part right after using the preset re-applies it.
                  if (ready && mutes[mine ?? part]) bandWithoutMe(part);
                }}
                aria-label="Your part"
                className="bg-transparent font-semibold text-stone-700 outline-none dark:text-stone-200"
              >
                {!mine && (
                  <option value="" disabled>
                    Pick…
                  </option>
                )}
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {AUDIO_STEM_LABELS[id]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!ready}
              onClick={resetMix}
              className={`${chip} text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800`}
            >
              Reset mix
            </button>
          </div>

          <ul className="mt-3 space-y-2">
            {ids.map((id) => {
              const Icon = STEM_ICONS[id];
              const gain = levels[id] ?? 1;
              const muted = Boolean(mutes[id]);
              const soloed = Boolean(solos[id]);
              return (
                <li key={id} className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-stone-500" aria-hidden />
                  <span className="w-14 shrink-0 text-sm font-semibold text-stone-700 dark:text-stone-200">
                    {AUDIO_STEM_LABELS[id]}
                  </span>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => toggleMute(id)}
                    aria-pressed={muted}
                    aria-label={
                      muted ? `Unmute ${AUDIO_STEM_LABELS[id]}` : `Mute ${AUDIO_STEM_LABELS[id]}`
                    }
                    className={`${chip} ${muted ? "bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => toggleSolo(id)}
                    aria-pressed={soloed}
                    aria-label={
                      soloed ? `Unsolo ${AUDIO_STEM_LABELS[id]}` : `Solo ${AUDIO_STEM_LABELS[id]}`
                    }
                    className={`${chip} ${soloed ? "bg-amber-500 text-stone-950" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
                  >
                    S
                  </button>
                  {/* iPhone and iPad don't let a page set volume: mute and solo only. */}
                  {canSetVolume() && (
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={gain}
                      disabled={!ready}
                      onChange={(e) => setGain(id, Number(e.target.value))}
                      aria-label={`${AUDIO_STEM_LABELS[id]} volume`}
                      className="min-w-0 flex-1 accent-amber-500"
                    />
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex items-center gap-2">
            <div
              role="group"
              aria-label="Mixer key"
              className="flex h-10 items-center rounded-full bg-stone-100 px-0.5 dark:bg-stone-800"
            >
              <button
                type="button"
                onClick={() => setSemitones(Math.max(-MAX_SHIFT, semitones - 1))}
                disabled={semitones <= -MAX_SHIFT}
                aria-label="Mixer down a half step"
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
                aria-label="Mixer up a half step"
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
                title="Play the mixer in the key the chords are in"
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
              onClick={() => setMasterVolume((v) => (v > 0 ? 0 : 1))}
              aria-label={masterVolume > 0 ? "Mute" : "Unmute"}
              className={roundButton}
            >
              {masterVolume === 0 ? (
                <VolumeX className="size-4" aria-hidden />
              ) : masterVolume < 0.5 ? (
                <Volume1 className="size-4" aria-hidden />
              ) : (
                <Volume2 className="size-4" aria-hidden />
              )}
            </button>
            {canSetVolume() ? (
              <>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={masterVolume}
                  onChange={(e) => setMasterVolume(Number(e.target.value))}
                  aria-label="Master volume"
                  className="min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-10 text-right text-xs text-stone-500 tabular-nums">
                  {Math.round(masterVolume * 100)}%
                </span>
              </>
            ) : (
              <span className="text-sm text-stone-500">Use the phone's buttons for volume.</span>
            )}
          </div>
        </div>
      )}
    </FloatingWindow>
  );
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
