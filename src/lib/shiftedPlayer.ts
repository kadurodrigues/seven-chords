// Playing a song's recording:
// - At 0 semitones (as recorded), `RecordingPlayer` streams through a native
//   `<audio>` element: instant startup on phones with no full-file PCM decode in
//   memory and no main-thread DSP competing with auto-scroll.
// - When shifted up or down by semitones, it decodes once and hands off to
//   `ShiftedPlayer` (SoundTouch time-stretching) at the current timestamp.

import { SimpleFilter, SoundTouch, WebAudioBufferSource, getWebAudioNode } from "soundtouchjs";

import type { TimedPlayer } from "./audioSync";

/** Frames handed to the browser per callback: about 0.1 s at 44.1 kHz. */
const BUFFER_SIZE = 4096;

export class ShiftedPlayer implements TimedPlayer {
  readonly duration: number;
  private readonly soundTouch = new SoundTouch();
  private readonly filter: SimpleFilter;
  private readonly node: ScriptProcessorNode;
  private readonly gain: GainNode;
  private readonly sampleRate: number;
  private readonly context: AudioContext;
  private readonly onEnd: () => void;
  private readonly onStateChange?: (playing: boolean) => void;
  private playing = false;
  private wasRunning = false;
  /**
   * The audio handed to the browser lately: each piece starts playing at `at` (audio
   * clock) with the recording's frame `from`. What's heard, not what's been read:
   * the filter reads ahead of the speakers by a few pieces.
   */
  private pieces: { at: number; from: number; frames: number }[] = [];
  /** The filter's output count and recording frame when it last started afresh. */
  private base = { out: 0, from: 0 };

  private readonly handleContextState = () => {
    if (!this.playing) return;
    if (this.context.state === "running") {
      this.wasRunning = true;
      return;
    }
    // Interrupted by a call, lock screen or another app after playback started.
    if (this.wasRunning) {
      this.pause();
      this.onStateChange?.(false);
    }
  };

  /** `onEnd` is called once when the recording plays to its end; it's then back at the start. */
  constructor(
    context: AudioContext,
    buffer: AudioBuffer,
    onEnd: () => void,
    onStateChange?: (playing: boolean) => void,
  ) {
    this.context = context;
    this.onEnd = onEnd;
    this.onStateChange = onStateChange;
    this.duration = buffer.duration;
    this.sampleRate = buffer.sampleRate;
    this.filter = new SimpleFilter(new WebAudioBufferSource(buffer), this.soundTouch, () =>
      this.ended(),
    );
    this.node = getWebAudioNode(context, this.filter, undefined, BUFFER_SIZE);
    const process = this.node.onaudioprocess!.bind(this.node);
    this.node.onaudioprocess = (event) => {
      const before = this.filter.position;
      process(event);
      // At the speed as recorded, each frame out is the next frame of the recording.
      this.pieces.push({
        at: event.playbackTime,
        from: this.base.from + (before - this.base.out),
        frames: this.filter.position - before,
      });
      if (this.pieces.length > 8) this.pieces.shift();
    };
    this.gain = context.createGain();
    this.gain.connect(context.destination);
    context.addEventListener?.("statechange", this.handleContextState);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Seconds into the recording, as heard. */
  get currentTime(): number {
    const now = this.context.currentTime;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i]!;
      if (piece.at > now) continue;
      const into = Math.min(piece.frames, (now - piece.at) * this.context.sampleRate);
      return Math.min(this.duration, (piece.from + into) / this.sampleRate);
    }
    return Math.min(this.duration, this.base.from / this.sampleRate);
  }

  /** From 0 (silent) to 1 (as recorded). */
  set volume(value: number) {
    this.gain.gain.value = Math.min(1, Math.max(0, value));
  }

  set semitones(value: number) {
    this.soundTouch.pitchSemitones = value;
  }

  play() {
    if (this.playing) return;
    if (this.currentTime >= this.duration) this.seek(0);
    this.node.connect(this.gain);
    this.playing = true;
    this.wasRunning = this.context.state === "running";
    void this.context.resume().then(
      () => {
        if (this.playing && this.context.state === "running") this.wasRunning = true;
      },
      () => {
        if (!this.playing) return;
        this.node.disconnect();
        this.playing = false;
        this.onStateChange?.(false);
      },
    );
  }

  pause() {
    if (!this.playing) return;
    // Back to what was heard: the audio read ahead is dropped, and plays on resuming.
    const heard = this.currentTime;
    this.node.disconnect();
    this.playing = false;
    this.wasRunning = false;
    this.seek(heard);
  }

  seek(seconds: number) {
    const clamped = Math.min(Math.max(0, seconds), this.duration);
    const frame = Math.round(clamped * this.sampleRate);
    this.filter.sourcePosition = frame;
    this.base = { out: this.filter.position, from: frame };
    this.pieces = [];
  }

  destroy() {
    this.pause();
    this.context.removeEventListener?.("statechange", this.handleContextState);
  }

  private ended() {
    // The node keeps asking for audio until it's disconnected; report the end once.
    if (!this.playing) return;
    this.pause();
    this.seek(0);
    this.onEnd();
  }
}

export interface RecordingCallbacks {
  onEnd: () => void;
  /** Called when the OS or media keys start or stop playback outside `play()`/`pause()`. */
  onStateChange?: (playing: boolean) => void;
}

/**
 * Plays a recording `Blob` natively at 0 semitones and switches transparently to
 * `ShiftedPlayer` whenever `semitones` is non-zero.
 */
export class RecordingPlayer implements TimedPlayer {
  readonly duration: number;
  private readonly blob: Blob;
  private readonly callbacks: RecordingCallbacks;
  private readonly objectUrl: string | null;
  private readonly element: HTMLAudioElement | null;
  private context: AudioContext | null = null;
  private shifted: ShiftedPlayer | null = null;
  private decoding: Promise<ShiftedPlayer> | null = null;
  private currentSemitones = 0;
  private currentVolume = 1;
  private playing = false;
  private pendingTime = 0;
  private disposed = false;

  private readonly handleElementEnded = () => {
    if (this.currentSemitones !== 0) return;
    this.playing = false;
    this.pendingTime = 0;
    if (this.element) this.element.currentTime = 0;
    this.callbacks.onEnd();
  };

  private readonly handleElementPause = () => {
    if (this.currentSemitones !== 0 || !this.playing || this.element?.ended) return;
    this.playing = false;
    this.callbacks.onStateChange?.(false);
  };

  private readonly handleElementPlay = () => {
    if (this.currentSemitones !== 0 || this.playing) return;
    this.playing = true;
    this.callbacks.onStateChange?.(true);
  };

  private constructor(
    blob: Blob,
    duration: number,
    callbacks: RecordingCallbacks,
    native: { element: HTMLAudioElement; objectUrl: string } | null,
    shifted: { context: AudioContext; player: ShiftedPlayer } | null,
  ) {
    this.blob = blob;
    this.duration = duration;
    this.callbacks = callbacks;
    this.element = native?.element ?? null;
    this.objectUrl = native?.objectUrl ?? null;
    if (shifted) {
      this.context = shifted.context;
      this.shifted = shifted.player;
    }
    if (this.element) {
      this.element.addEventListener("ended", this.handleElementEnded);
      this.element.addEventListener("pause", this.handleElementPause);
      this.element.addEventListener("play", this.handleElementPlay);
    }
  }

  static async create(
    blob: Blob,
    initialSemitones: number,
    callbacks: RecordingCallbacks,
  ): Promise<RecordingPlayer> {
    if (initialSemitones === 0 && typeof Audio !== "undefined") {
      const native = await loadNativeAudio(blob);
      if (native) {
        const instance = new RecordingPlayer(blob, native.duration, callbacks, native, null);
        return instance;
      }
    }
    const context = new AudioContext();
    try {
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      let instance: RecordingPlayer | null = null;
      const player = new ShiftedPlayer(
        context,
        buffer,
        () => instance?.handleShiftedEnded(),
        (next) => instance?.handleShiftedState(next),
      );
      player.semitones = initialSemitones;
      const native = typeof Audio !== "undefined" ? await loadNativeAudio(blob) : null;
      instance = new RecordingPlayer(blob, player.duration, callbacks, native, { context, player });
      instance.currentSemitones = initialSemitones;
      return instance;
    } catch (e) {
      void context.close();
      throw e;
    }
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTime(): number {
    if (this.currentSemitones === 0 && this.element) {
      return Math.min(this.duration, this.element.currentTime);
    }
    if (this.shifted) return this.shifted.currentTime;
    return this.pendingTime;
  }

  set volume(value: number) {
    const clamped = Math.min(1, Math.max(0, value));
    this.currentVolume = clamped;
    if (this.element) {
      this.element.volume = clamped;
      // On iOS/iPadOS, `element.volume` is read-only, whereas `muted` is honoured.
      this.element.muted = clamped === 0;
    }
    if (this.shifted) this.shifted.volume = clamped;
  }

  set semitones(value: number) {
    if (value === this.currentSemitones) return;
    const at = this.currentTime;
    const wasPlaying = this.playing;
    this.pendingTime = at;
    this.currentSemitones = value;

    if (value === 0 && this.element) {
      this.shifted?.pause();
      this.element.currentTime = at;
      if (wasPlaying) this.startElement();
      return;
    }

    // Switching away from 0 semitones: pause native `<audio>` and spin up SoundTouch.
    // Creating/resuming `AudioContext` synchronously here runs inside the tap gesture.
    if (this.element && !this.element.paused) this.element.pause();
    if (!this.context) this.context = new AudioContext();
    if (wasPlaying) void this.context.resume();

    void this.ensureShifted().then(
      (shifted) => {
        if (this.disposed || this.currentSemitones === 0) return;
        shifted.semitones = this.currentSemitones;
        shifted.volume = this.currentVolume;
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

  play() {
    if (this.playing || this.disposed) return;
    if (this.currentTime >= this.duration) this.seek(0);
    this.playing = true;

    if (this.currentSemitones === 0 && this.element) {
      this.startElement();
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
    if (this.element && !this.element.paused) this.element.pause();
    this.shifted?.pause();
  }

  seek(seconds: number) {
    const clamped = Math.min(Math.max(0, seconds), this.duration);
    this.pendingTime = clamped;
    if (this.element) this.element.currentTime = clamped;
    this.shifted?.seek(clamped);
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.playing = false;
    if (this.element) {
      this.element.removeEventListener("ended", this.handleElementEnded);
      this.element.removeEventListener("pause", this.handleElementPause);
      this.element.removeEventListener("play", this.handleElementPlay);
      this.element.pause();
      this.element.removeAttribute("src");
      this.element.load();
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.shifted?.destroy();
    if (this.context) void this.context.close();
  }

  private startElement() {
    if (!this.element) return;
    void this.element.play().catch(() => {
      if (this.disposed || !this.playing || this.currentSemitones !== 0) return;
      this.playing = false;
      this.callbacks.onStateChange?.(false);
    });
  }

  private ensureShifted(): Promise<ShiftedPlayer> {
    if (this.shifted) return Promise.resolve(this.shifted);
    if (!this.decoding) {
      const context = this.context ?? (this.context = new AudioContext());
      this.decoding = this.blob
        .arrayBuffer()
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => {
          const player = new ShiftedPlayer(
            context,
            buffer,
            () => this.handleShiftedEnded(),
            (next) => this.handleShiftedState(next),
          );
          player.semitones = this.currentSemitones;
          player.volume = this.currentVolume;
          this.shifted = player;
          return player;
        })
        .catch((e: unknown) => {
          this.decoding = null;
          throw e;
        });
    }
    return this.decoding;
  }

  private handleShiftedEnded() {
    if (this.currentSemitones === 0 && this.element) return;
    this.playing = false;
    this.pendingTime = 0;
    this.callbacks.onEnd();
  }

  private handleShiftedState(next: boolean) {
    if (this.currentSemitones === 0 && this.element) return;
    if (this.playing === next) return;
    this.playing = next;
    this.callbacks.onStateChange?.(next);
  }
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
