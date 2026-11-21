// Experimental multi-stem rehearsal player: several Demucs files share one clock,
// each with its own level (mute/solo). At 0 semitones they play as native <audio>
// elements, levelled by their own volume and mute (so mute never pauses a stem and
// desyncs the pack). When the key is shifted, stems are mixed to one buffer and
// handed to ShiftedPlayer (SoundTouch), same idea as RecordingPlayer.

import type { TimedPlayer } from "./audioSync";
import { ShiftedPlayer } from "./shiftedPlayer";
import { AUDIO_STEM_IDS, type AudioStemId } from "./stems";

// Keeping the stems together. Phones (iOS especially) start each <audio> at a
// slightly different moment, report currentTime coarsely and with jitter, and
// rebuffer after every seek, so correcting eagerly does more harm than drift:
// each seek is a dropout, and reacting to jitter turns into constant stutter.
// So corrections are calm: wait for the stems to settle, smooth the readings,
// ease small drift with a slight speed change, and only rarely seek them all.

/** After play, a seek or a regroup, how long (ms) the stems are left to settle. */
export const SETTLE_MS = 1500;
/** Smoothed drift (seconds) past which a stem is eased back with a speed nudge. */
export const NUDGE_FROM = 0.05;
/** Smoothed drift (seconds) under which a nudged stem goes back to normal speed. */
export const NUDGE_UNTIL = 0.015;
/** The speed nudge: 2% faster or slower, kept in pitch, not audible. */
export const NUDGE = 0.02;
/** Least time (ms) between speed changes on one stem. */
export const RATE_CHANGE_EVERY_MS = 1000;
/**
 * Smoothed drift (seconds) past which easing would take too long, and every stem
 * is seeked to the same point together (never one at a time: a lone seek comes
 * back late on phones). At most once per REGROUP_EVERY_MS.
 */
export const REGROUP_AFTER = 0.3;
export const REGROUP_EVERY_MS = 5000;
/** How much each new reading moves the smoothed drift (0–1). */
const SMOOTHING = 0.25;
/** HTMLMediaElement.HAVE_FUTURE_DATA: enough buffered to keep playing. */
const HAVE_FUTURE_DATA = 3;
/** Longest wait (ms) for every stem to be ready before an aligned start goes anyway. */
const ALIGN_TIMEOUT_MS = 4000;

/** Counters for the Mixer's ?debug=mixer line. */
export interface SyncStats {
  regroups: number;
  rateChanges: number;
  /** Each stem's smoothed drift from the lead, in ms (the lead is 0). */
  drift: number[];
  settling: boolean;
  /** Where the time comes from: the stems' own clock, or the mixer's (see currentTime). */
  clock: "stems" | "own";
}

export type StemBlobs = Partial<Record<AudioStemId, Blob>>;

export interface StemMixerCallbacks {
  onEnd: () => void;
  onStateChange?: (playing: boolean) => void;
}

type StemChannel = {
  id: AudioStemId;
  element: HTMLAudioElement;
  objectUrl: string;
  /** User fader 0–1. */
  gain: number;
  muted: boolean;
};

/**
 * Plays whichever Demucs stems were uploaded, in sync. Missing stems are simply
 * absent; solo/mute and "band without me" are gain rules on top.
 */
export class StemMixer implements TimedPlayer {
  readonly duration: number;
  readonly stemIds: AudioStemId[];
  private readonly channels: StemChannel[];
  private readonly callbacks: StemMixerCallbacks;
  private readonly blobs: StemBlobs;
  private masterVolume = 1;
  private soloed: Set<AudioStemId> = new Set();
  private playing = false;
  private settleUntil = 0;
  /** While stems are paused, seeked and loading for an aligned start; see align(). */
  private aligning = false;
  private alignRun = 0;
  /** Every stem silent while an aligned start loads (see align()). */
  private alignMuted = false;
  private lastRegroup = -Infinity;
  private smoothed: (number | undefined)[] = [];
  private lastRateChange: number[] = [];
  private stats: SyncStats = {
    regroups: 0,
    rateChanges: 0,
    drift: [],
    settling: true,
    clock: "stems",
  };
  /**
   * The mixer's own clock: the time the stems were started together from, and
   * when (performance.now()); null while they aren't playing. See currentTime.
   */
  private startedFrom = 0;
  private startedAt: number | null = null;
  private disposed = false;
  private currentSemitones = 0;
  private pendingTime = 0;
  private context: AudioContext | null = null;
  private shifted: ShiftedPlayer | null = null;
  private mixing: Promise<ShiftedPlayer> | null = null;
  /** Decoded PCM per stem, filled lazily for pitch-shift. */
  private buffers = new Map<AudioStemId, AudioBuffer>();

  private constructor(
    channels: StemChannel[],
    duration: number,
    blobs: StemBlobs,
    callbacks: StemMixerCallbacks,
  ) {
    this.channels = channels;
    this.duration = duration;
    this.blobs = blobs;
    this.callbacks = callbacks;
    this.stemIds = channels.map((c) => c.id);
    for (const ch of channels) {
      // Set once, so a speed nudge never shifts the pitch.
      ch.element.preservesPitch = true;
      ch.element.addEventListener("ended", this.handleElementEnded);
      ch.element.addEventListener("pause", this.handleElementPause);
      ch.element.addEventListener("play", this.handleElementPlay);
    }
    this.applyGains();
  }

  static async create(blobs: StemBlobs, callbacks: StemMixerCallbacks): Promise<StemMixer> {
    const loaded: StemChannel[] = [];
    let duration = 0;
    try {
      for (const id of AUDIO_STEM_IDS) {
        const blob = blobs[id];
        if (!blob) continue;
        const native = await loadNativeAudio(blob);
        if (!native) throw new Error(`Couldn't load the ${id} stem.`);
        duration = Math.max(duration, native.duration);
        loaded.push({
          id,
          element: native.element,
          objectUrl: native.objectUrl,
          gain: 1,
          muted: false,
        });
      }
    } catch (e) {
      for (const ch of loaded) {
        ch.element.pause();
        URL.revokeObjectURL(ch.objectUrl);
      }
      throw e;
    }
    if (loaded.length === 0) throw new Error("No stems to play.");
    return new StemMixer(loaded, duration, blobs, callbacks);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /**
   * Seconds into the song. The lead stem's own time when it's moving; otherwise
   * the mixer's clock, counted from when the stems were started together. On
   * iPhone, stems that were paused, seeked and restarted by code can keep playing
   * while reporting 0, which froze the progress bar and the page following it.
   */
  get currentTime(): number {
    if (this.currentSemitones !== 0 && this.shifted) return this.shifted.currentTime;
    const lead = this.channels[0]?.element;
    if (!lead || this.startedAt === null) return this.pendingTime;
    return Math.min(this.duration, this.stemClockWorks() ? lead.currentTime : this.ownClock());
  }

  private ownClock(now = performance.now()): number {
    return this.startedAt === null
      ? this.pendingTime
      : this.startedFrom + Math.max(0, now - this.startedAt) / 1000;
  }

  /** Whether the lead stem's time has moved on since they were started together. */
  private stemClockWorks(): boolean {
    const lead = this.channels[0]?.element;
    return Boolean(lead) && lead!.currentTime > this.startedFrom + 0.25;
  }

  getStemGain(id: AudioStemId): number {
    return this.channels.find((c) => c.id === id)?.gain ?? 0;
  }

  isStemMuted(id: AudioStemId): boolean {
    return this.channels.find((c) => c.id === id)?.muted ?? true;
  }

  isStemSoloed(id: AudioStemId): boolean {
    return this.soloed.has(id);
  }

  /** Master loudness 0–1, applied on top of each stem fader. */
  set volume(value: number) {
    this.masterVolume = clamp01(value);
    this.applyGains();
    if (this.shifted) this.shifted.volume = this.masterVolume;
  }

  get volume(): number {
    return this.masterVolume;
  }

  setStemGain(id: AudioStemId, value: number) {
    const ch = this.channels.find((c) => c.id === id);
    if (!ch) return;
    ch.gain = clamp01(value);
    this.touchMix();
  }

  setStemMuted(id: AudioStemId, muted: boolean) {
    const ch = this.channels.find((c) => c.id === id);
    if (!ch) return;
    ch.muted = muted;
    this.touchMix();
  }

  setStemSoloed(id: AudioStemId, solo: boolean) {
    if (solo) this.soloed.add(id);
    else this.soloed.delete(id);
    this.touchMix();
  }

  /** “Band without me”: mute just the player's own stem, unmute the rest. */
  bandWithout(part: AudioStemId) {
    for (const ch of this.channels) {
      ch.muted = ch.id === part;
    }
    this.soloed.clear();
    this.touchMix();
  }

  clearMutesAndSolos() {
    for (const ch of this.channels) ch.muted = false;
    this.soloed.clear();
    this.touchMix();
  }

  set semitones(value: number) {
    if (value === this.currentSemitones) return;
    const at = this.currentTime;
    const wasPlaying = this.playing;
    this.pendingTime = at;
    this.currentSemitones = value;

    if (value === 0) {
      this.shifted?.pause();
      this.seekElements(at);
      this.applyGains();
      if (wasPlaying) this.startElements();
      return;
    }

    this.cancelAlign();
    for (const ch of this.channels) {
      if (!ch.element.paused) ch.element.pause();
    }
    if (!this.context) this.context = new AudioContext();
    if (wasPlaying) void this.context.resume();
    void this.ensureShifted().then(
      (shifted) => {
        if (this.disposed || this.currentSemitones === 0) return;
        shifted.semitones = this.currentSemitones;
        shifted.volume = this.masterVolume;
        shifted.seek(this.pendingTime);
        if (this.playing) shifted.play();
      },
      () => {
        if (this.disposed) return;
        this.playing = false;
        this.callbacks.onStateChange?.(false);
      },
    );
  }

  get semitones(): number {
    return this.currentSemitones;
  }

  play() {
    if (this.playing || this.disposed) return;
    if (this.currentTime >= this.duration) this.seek(0);
    this.playing = true;

    if (this.currentSemitones === 0) {
      this.startElements();
      return;
    }

    if (!this.context) this.context = new AudioContext();
    void this.context.resume();
    if (this.shifted) {
      this.shifted.play();
    } else {
      void this.ensureShifted().then((shifted) => {
        if (this.disposed || !this.playing || this.currentSemitones === 0) return;
        shifted.seek(this.pendingTime);
        shifted.play();
      });
    }
  }

  pause() {
    if (!this.playing) return;
    this.cancelAlign();
    this.pendingTime = this.currentTime;
    this.startedAt = null;
    this.playing = false;
    for (const ch of this.channels) {
      if (!ch.element.paused) ch.element.pause();
    }
    this.resetSync();
    this.shifted?.pause();
  }

  seek(seconds: number) {
    const clamped = Math.min(Math.max(0, seconds), this.duration);
    this.pendingTime = clamped;
    this.shifted?.seek(clamped);
    // While playing, the stems restart together from there; paused, they just move.
    if (this.playing && this.currentSemitones === 0) void this.align(clamped);
    else this.seekElements(clamped);
  }

  /**
   * Keeps the stems on the lead's clock; call regularly (every ~100 ms) while
   * playing. See the notes at the top: it waits for the stems to settle, smooths
   * the readings, eases small drift by speed and only rarely seeks them all.
   */
  syncDrift(now = performance.now()) {
    if (this.currentSemitones !== 0 || !this.playing || this.aligning) return;
    const stemClock = this.startedAt === null || this.stemClockWorks();
    this.stats.clock = stemClock ? "stems" : "own";
    // Without the stems' own time there's nothing to line up by, and no "ended"
    // to count on either: the mixer's clock says when the song is over.
    if (!stemClock) {
      if (this.ownClock(now) >= this.duration) this.finish();
      return;
    }
    if (this.channels.length < 2) return;
    this.keepElementsRunning();
    const busy = this.channels.some(
      (ch) => ch.element.paused || ch.element.seeking || ch.element.readyState < HAVE_FUTURE_DATA,
    );
    this.stats.settling = busy || now < this.settleUntil;
    if (this.stats.settling) return;

    const lead = this.channels[0]!.element.currentTime;
    const drift = this.channels.map((ch, i) => {
      const d = ch.element.currentTime - lead;
      const before = this.smoothed[i];
      return (this.smoothed[i] = before === undefined ? d : before + (d - before) * SMOOTHING);
    });
    this.stats.drift = drift.map((d) => Math.round(d * 1000));

    if (
      drift.some((d) => Math.abs(d) > REGROUP_AFTER) &&
      now - this.lastRegroup >= REGROUP_EVERY_MS
    ) {
      this.regroup(now);
      return;
    }
    for (let i = 1; i < this.channels.length; i++) {
      const el = this.channels[i]!.element;
      const d = drift[i]!;
      // Ahead (d > 0) plays slower, behind plays faster; between the two
      // thresholds a stem keeps whatever speed it has, so it doesn't flip-flop.
      const rate =
        Math.abs(d) > NUDGE_FROM ? 1 - Math.sign(d) * NUDGE : Math.abs(d) < NUDGE_UNTIL ? 1 : null;
      if (rate === null || Math.abs(el.playbackRate - rate) < 0.001) continue;
      if (now - (this.lastRateChange[i] ?? -Infinity) < RATE_CHANGE_EVERY_MS) continue;
      el.playbackRate = rate;
      this.lastRateChange[i] = now;
      this.stats.rateChanges++;
    }
  }

  /** Seeks every stem to the lead's position at once, so they rebuffer and restart together. */
  regroup(now = performance.now()) {
    if (this.currentSemitones !== 0 || this.aligning) return;
    const at = this.currentTime;
    this.lastRegroup = now;
    this.stats.regroups++;
    if (this.playing) void this.align(at);
    else this.seekElements(at);
  }

  /**
   * An aligned start, like a count-in, for a seek or regroup while playing (not the
   * first Play: see startElements): pause every stem, seek them all to `at`, wait
   * until every one has loaded there, then start them all at once. Seeking stems
   * while they play doesn't work on iPhone: each comes back after its own reload,
   * one of them about half a second before the rest. Silent meanwhile, so a pause
   * in the sound rather than a stutter.
   */
  private async align(at: number) {
    const run = ++this.alignRun;
    this.aligning = true;
    this.pendingTime = at;
    this.startedAt = null;
    this.setAligningMute(true);
    for (const ch of this.channels) if (!ch.element.paused) ch.element.pause();
    this.seekElements(at);
    await Promise.all(this.channels.map((ch) => whenReady(ch.element, ALIGN_TIMEOUT_MS)));
    if (run !== this.alignRun) return;
    this.aligning = false;
    this.setAligningMute(false);
    if (this.disposed || !this.playing || this.currentSemitones !== 0) return;
    this.resetSync();
    this.startedFrom = at;
    this.startedAt = performance.now();
    this.playElements();
  }

  /** Ends an aligned start that's under way (pause, another seek, a key change). */
  private cancelAlign() {
    if (!this.aligning) return;
    this.alignRun++;
    this.aligning = false;
    this.setAligningMute(false);
  }

  private setAligningMute(silent: boolean) {
    this.alignMuted = silent;
    this.applyGains();
  }

  /** How syncing is going, for the Mixer's diagnostics line. */
  get syncStats(): SyncStats {
    return { ...this.stats, drift: [...this.stats.drift] };
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.playing = false;
    for (const ch of this.channels) {
      ch.element.removeEventListener("ended", this.handleElementEnded);
      ch.element.removeEventListener("pause", this.handleElementPause);
      ch.element.removeEventListener("play", this.handleElementPlay);
      ch.element.pause();
      ch.element.removeAttribute("src");
      ch.element.load();
      URL.revokeObjectURL(ch.objectUrl);
    }
    this.shifted?.destroy();
    if (this.context) void this.context.close();
    this.buffers.clear();
  }

  /**
   * Gain change: update levels. Mute/solo only touch GainNodes, so the stems keep
   * their clocks and nothing is seeked; the regular syncDrift keeps them in line.
   */
  private touchMix() {
    this.applyGains();
    if (this.currentSemitones !== 0) void this.remixedShifted(true);
  }

  private effectiveGain(ch: StemChannel): number {
    if (ch.muted) return 0;
    if (this.soloed.size > 0 && !this.soloed.has(ch.id)) return 0;
    return ch.gain * this.masterVolume;
  }

  /**
   * Levels by each <audio>'s own volume and mute: never pauses or seeks, so the
   * stems keep their clocks. Not through Web Audio (MediaElementSource): on iPhone,
   * with several elements routed that way, all but the first fell behind by over a
   * second within seconds. iOS ignores `volume`, so there only mute/solo apply.
   */
  private applyGains() {
    const adjustable = canSetVolume();
    for (const ch of this.channels) {
      const g = this.effectiveGain(ch);
      if (adjustable) ch.element.volume = g;
      ch.element.muted = this.alignMuted || g === 0;
    }
  }

  /** Every seek goes through here, so the stems always get time to settle after. */
  private seekElements(seconds: number) {
    for (const ch of this.channels) ch.element.currentTime = seconds;
    this.resetSync();
  }

  /** Normal speed, fresh readings, and a moment to settle before correcting again. */
  private resetSync() {
    for (const ch of this.channels) {
      if (ch.element.playbackRate !== 1) ch.element.playbackRate = 1;
    }
    this.smoothed = [];
    this.settleUntil = performance.now() + SETTLE_MS;
  }

  private keepElementsRunning() {
    if (!this.playing || this.aligning || this.currentSemitones !== 0) return;
    for (const ch of this.channels) {
      if (!ch.element.paused || ch.element.ended) continue;
      void ch.element.play().catch(() => undefined);
    }
  }

  /**
   * Starts every stem at once, right away. Called from the tap on Play: iOS only
   * lets audio start within a tap, so there's no waiting here (an aligned start,
   * which pauses and waits for loading first, was refused until the third tap).
   * Once a stem has played, later aligned starts (seeks, regroups) are allowed.
   */
  private startElements() {
    this.cancelAlign();
    this.applyGains();
    if (this.context) void this.context.resume();
    const at = this.pendingTime || this.channels[0]?.element.currentTime || 0;
    if (this.channels.some((ch) => Math.abs(ch.element.currentTime - at) > 0.05))
      this.seekElements(at);
    else this.resetSync();
    this.startedFrom = at;
    this.startedAt = performance.now();
    this.playElements();
  }

  /** play() on every stem. If the browser refuses one, everything stops cleanly. */
  private playElements() {
    for (const ch of this.channels) {
      void ch.element.play().catch((e: unknown) => {
        // Interrupted by a pause or seek of ours: not a failure.
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (this.disposed || !this.playing || this.currentSemitones !== 0) return;
        this.pause();
        this.callbacks.onStateChange?.(false);
      });
    }
  }

  private readonly handleElementEnded = () => {
    if (this.currentSemitones !== 0 || !this.playing) return;
    const lead = this.channels[0]?.element;
    if (!lead || !lead.ended) return;
    this.finish();
  };

  /** The song played to its end: back to the start, stopped. */
  private finish() {
    this.playing = false;
    this.startedAt = null;
    this.pendingTime = 0;
    for (const ch of this.channels) if (!ch.element.paused) ch.element.pause();
    this.seekElements(0);
    this.callbacks.onEnd();
  }

  private readonly handleElementPause = () => {
    if (this.currentSemitones !== 0 || !this.playing || this.aligning) return;
    const lead = this.channels[0]?.element;
    if (!lead || lead.ended || !lead.paused) return;
    if (this.channels.some((c) => !c.element.paused)) {
      // One stem stalled: restart it rather than stopping the mix; syncDrift lines
      // it up once it's playing again.
      this.keepElementsRunning();
      return;
    }
    this.playing = false;
    this.callbacks.onStateChange?.(false);
  };

  private readonly handleElementPlay = () => {
    if (this.currentSemitones !== 0 || this.playing) return;
    this.playing = true;
    this.callbacks.onStateChange?.(true);
  };

  private async ensureBuffers(context: AudioContext) {
    for (const ch of this.channels) {
      if (this.buffers.has(ch.id)) continue;
      const blob = this.blobs[ch.id];
      if (!blob) continue;
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      this.buffers.set(ch.id, buffer);
    }
  }

  private mixBuffers(context: AudioContext): AudioBuffer {
    const parts = this.channels
      .map((ch) => {
        const buffer = this.buffers.get(ch.id);
        if (!buffer) return null;
        const stemGain =
          ch.muted || (this.soloed.size > 0 && !this.soloed.has(ch.id)) ? 0 : ch.gain;
        return { buffer, gain: stemGain };
      })
      .filter((p): p is { buffer: AudioBuffer; gain: number } => p !== null);

    const sampleRate = parts[0]?.buffer.sampleRate ?? context.sampleRate;
    const channels = Math.max(1, ...parts.map((p) => p.buffer.numberOfChannels));
    const length = Math.max(1, ...parts.map((p) => p.buffer.length));
    const out = context.createBuffer(channels, length, sampleRate);
    for (const { buffer, gain } of parts) {
      if (gain === 0) continue;
      for (let c = 0; c < channels; c++) {
        const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
        const dst = out.getChannelData(c);
        for (let i = 0; i < src.length; i++) dst[i] += src[i]! * gain;
      }
    }
    return out;
  }

  private ensureShifted(): Promise<ShiftedPlayer> {
    if (this.shifted && !this.mixing) return Promise.resolve(this.shifted);
    return this.remixedShifted(false);
  }

  private remixedShifted(keepPlaying: boolean): Promise<ShiftedPlayer> {
    const context = this.context ?? (this.context = new AudioContext());
    const at = this.playing ? this.currentTime : this.pendingTime || this.currentTime;
    const shouldPlay = keepPlaying && this.playing;
    this.mixing = this.ensureBuffers(context)
      .then(() => {
        if (this.disposed) throw new Error("disposed");
        const mixed = this.mixBuffers(context);
        // Mixing takes a moment, during which the old mix kept playing: pick up from
        // where it is now, not from a position saved earlier.
        const from = this.playing && this.shifted ? this.shifted.currentTime : at;
        this.shifted?.destroy();
        const player = new ShiftedPlayer(
          context,
          mixed,
          () => this.handleShiftedEnded(),
          (next) => this.handleShiftedState(next),
        );
        player.semitones = this.currentSemitones;
        player.volume = this.masterVolume;
        player.seek(from);
        this.shifted = player;
        if (shouldPlay) player.play();
        return player;
      })
      .finally(() => {
        this.mixing = null;
      });
    return this.mixing;
  }

  private handleShiftedEnded() {
    if (this.currentSemitones === 0) return;
    this.playing = false;
    this.pendingTime = 0;
    this.callbacks.onEnd();
  }

  private handleShiftedState(next: boolean) {
    if (this.currentSemitones === 0) return;
    if (this.playing === next) return;
    this.playing = next;
    this.callbacks.onStateChange?.(next);
  }
}

/** Resolves once `element` has loaded enough to play where it is, or after `timeoutMs`. */
function whenReady(element: HTMLAudioElement, timeoutMs: number): Promise<void> {
  const ready = () => !element.seeking && element.readyState >= HAVE_FUTURE_DATA;
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const events = ["canplay", "canplaythrough", "seeked", "loadeddata"] as const;
    const done = () => {
      clearTimeout(timer);
      for (const type of events) element.removeEventListener(type, check);
      resolve();
    };
    const check = () => {
      if (ready()) done();
    };
    const timer = setTimeout(done, timeoutMs);
    for (const type of events) element.addEventListener(type, check);
  });
}

let volumeSettable: boolean | undefined;

/**
 * Whether this browser lets a page set an <audio>'s volume. iOS doesn't (it's the
 * hardware buttons'), so there the Mixer offers mute and solo, but no faders.
 */
export function canSetVolume(): boolean {
  if (volumeSettable === undefined) {
    try {
      const probe = new Audio();
      probe.volume = 0.5;
      volumeSettable = Math.abs(probe.volume - 0.5) < 0.01;
    } catch {
      volumeSettable = true;
    }
  }
  return volumeSettable;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function loadNativeAudio(
  blob: Blob,
): Promise<{ element: HTMLAudioElement; objectUrl: string; duration: number } | null> {
  return new Promise((resolve) => {
    if (typeof URL.createObjectURL !== "function") {
      resolve(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    const element = new Audio();
    element.preload = "auto";
    element.setAttribute("playsinline", "");

    const cleanup = () => {
      element.removeEventListener("loadedmetadata", onReady);
      element.removeEventListener("durationchange", onReady);
      element.removeEventListener("error", onError);
    };
    const onReady = () => {
      if (!Number.isFinite(element.duration) || element.duration <= 0) return;
      cleanup();
      resolve({ element, objectUrl, duration: element.duration });
    };
    const onError = () => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    element.addEventListener("loadedmetadata", onReady);
    element.addEventListener("durationchange", onReady);
    element.addEventListener("error", onError);
    element.src = objectUrl;
  });
}
