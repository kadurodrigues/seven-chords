// Experimental multi-stem rehearsal player: several Demucs files share one clock,
// each with its own gain (mute/solo). At 0 semitones they play as native <audio>
// elements routed through Web Audio GainNodes (so mute never pauses a stem and
// desyncs the pack). When the key is shifted, stems are mixed to one buffer and
// handed to ShiftedPlayer (SoundTouch), same idea as RecordingPlayer.

import type { TimedPlayer } from "./audioSync";
import { ShiftedPlayer } from "./shiftedPlayer";
import { AUDIO_STEM_IDS, type AudioStemId } from "./stems";

/**
 * How far (seconds) a stem may wander from the lead before it's eased back by
 * playing it a little faster or slower. Easing never interrupts the sound.
 */
export const DRIFT_TOLERANCE = 0.03;
/**
 * Past this (seconds), easing would take too long: every stem is seeked to the same
 * point together. Seeking one stem while the rest play leaves it late on phones
 * (it rebuffers after the seek, and iOS reports the time coarsely), so stems are
 * never seeked one at a time.
 */
export const REGROUP_AFTER = 0.25;
/** Most a stem's speed is nudged while easing back into line (±4%: not audible). */
const MAX_NUDGE = 0.04;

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
  /** Web Audio fader; null until the graph is wired. */
  gainNode: GainNode | null;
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
  private disposed = false;
  private currentSemitones = 0;
  private pendingTime = 0;
  private context: AudioContext | null = null;
  private graphReady = false;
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
      // Elements always run unmuted at full element volume; loudness is GainNodes.
      ch.element.volume = 1;
      ch.element.muted = false;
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
          gainNode: null,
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

  get currentTime(): number {
    if (this.currentSemitones !== 0 && this.shifted) return this.shifted.currentTime;
    const lead = this.channels[0]?.element;
    if (!lead) return this.pendingTime;
    return Math.min(this.duration, lead.currentTime);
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
    this.pendingTime = this.currentTime;
    this.playing = false;
    for (const ch of this.channels) {
      if (!ch.element.paused) ch.element.pause();
      setRate(ch.element, 1);
    }
    this.shifted?.pause();
  }

  seek(seconds: number) {
    const clamped = Math.min(Math.max(0, seconds), this.duration);
    this.pendingTime = clamped;
    this.seekElements(clamped);
    this.shifted?.seek(clamped);
  }

  /**
   * Keeps the stems on the lead's clock (call regularly while playing). A stem that
   * has wandered a little is eased back by nudging its speed; one far off makes all
   * the stems seek to the same point together.
   */
  syncDrift() {
    if (this.currentSemitones !== 0 || this.channels.length < 2) return;
    const lead = this.channels[0]!.element.currentTime;
    const offsets = this.channels.map((ch) => ch.element.currentTime - lead);
    if (offsets.some((d) => Math.abs(d) > REGROUP_AFTER)) {
      this.regroup();
      return;
    }
    for (let i = 1; i < this.channels.length; i++) {
      const d = offsets[i]!;
      // Ahead (d > 0) plays slower, behind plays faster; in line plays as recorded.
      setRate(
        this.channels[i]!.element,
        Math.abs(d) > DRIFT_TOLERANCE ? 1 - Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, d)) : 1,
      );
    }
    this.keepElementsRunning();
  }

  /** Seeks every stem to the lead's position at once, so they rebuffer and restart together. */
  regroup() {
    if (this.currentSemitones !== 0) return;
    const at = this.channels[0]?.element.currentTime ?? this.pendingTime;
    for (const ch of this.channels) setRate(ch.element, 1);
    this.seekElements(at);
    this.keepElementsRunning();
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
   * Route each <audio> through a GainNode so mute/solo only changes gain — the
   * element keeps decoding and advancing, which stops mute/unmute desync.
   */
  private ensureGraph() {
    if (this.graphReady || typeof AudioContext === "undefined") return;
    try {
      const context = this.context ?? (this.context = new AudioContext());
      const master = context.createGain();
      master.connect(context.destination);
      for (const ch of this.channels) {
        const source = context.createMediaElementSource(ch.element);
        const gain = context.createGain();
        source.connect(gain);
        gain.connect(master);
        ch.gainNode = gain;
        ch.element.volume = 1;
        ch.element.muted = false;
      }
      this.graphReady = true;
    } catch {
      // Tests / older browsers: fall back to element.volume.
      this.graphReady = false;
    }
  }

  private applyGains() {
    this.ensureGraph();
    for (const ch of this.channels) {
      const g = this.effectiveGain(ch);
      if (ch.gainNode) {
        ch.gainNode.gain.value = g;
        ch.element.volume = 1;
        ch.element.muted = false;
      } else {
        ch.element.volume = g;
        ch.element.muted = g === 0;
      }
    }
  }

  private seekElements(seconds: number) {
    for (const ch of this.channels) ch.element.currentTime = seconds;
  }

  private keepElementsRunning() {
    if (!this.playing || this.currentSemitones !== 0) return;
    for (const ch of this.channels) {
      if (!ch.element.paused || ch.element.ended) continue;
      void ch.element.play().catch(() => undefined);
    }
  }

  private startElements() {
    this.applyGains();
    if (this.context) void this.context.resume();
    // Align every stem to the same instant before play() so they start together.
    const at = this.pendingTime || this.channels[0]?.element.currentTime || 0;
    for (const ch of this.channels) setRate(ch.element, 1);
    this.seekElements(at);
    for (const ch of this.channels) {
      void ch.element.play().catch(() => {
        if (this.disposed || !this.playing || this.currentSemitones !== 0) return;
        this.playing = false;
        this.callbacks.onStateChange?.(false);
      });
    }
  }

  private readonly handleElementEnded = () => {
    if (this.currentSemitones !== 0 || !this.playing) return;
    const lead = this.channels[0]?.element;
    if (!lead || !lead.ended) return;
    this.playing = false;
    this.pendingTime = 0;
    this.seekElements(0);
    this.callbacks.onEnd();
  };

  private readonly handleElementPause = () => {
    if (this.currentSemitones !== 0 || !this.playing) return;
    const lead = this.channels[0]?.element;
    if (!lead || lead.ended || !lead.paused) return;
    if (this.channels.some((c) => !c.element.paused)) {
      // One stem stalled; restart it and line everything up rather than stopping the mix.
      this.keepElementsRunning();
      this.regroup();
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

/** Changes a stem's speed only when it differs, keeping its pitch. */
function setRate(element: HTMLAudioElement, rate: number) {
  if (Math.abs(element.playbackRate - rate) < 0.001) return;
  element.preservesPitch = true;
  element.playbackRate = rate;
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
