// Plays a decoded recording moved up or down by semitones at its own tempo, using
// SoundTouch's time-stretching. Pausing disconnects the processing node, which
// stops the browser pulling audio through it, so nothing is processed while paused.

import { SimpleFilter, SoundTouch, WebAudioBufferSource, getWebAudioNode } from "soundtouchjs";

/** Frames handed to the browser per callback: about 0.1 s at 44.1 kHz. */
const BUFFER_SIZE = 4096;

export class ShiftedPlayer {
  readonly duration: number;
  private readonly soundTouch = new SoundTouch();
  private readonly filter: SimpleFilter;
  private readonly node: ScriptProcessorNode;
  private readonly gain: GainNode;
  private readonly sampleRate: number;
  private readonly context: AudioContext;
  private readonly onEnd: () => void;
  private playing = false;

  /** `onEnd` is called once when the recording plays to its end; it's then back at the start. */
  constructor(context: AudioContext, buffer: AudioBuffer, onEnd: () => void) {
    this.context = context;
    this.onEnd = onEnd;
    this.duration = buffer.duration;
    this.sampleRate = buffer.sampleRate;
    this.filter = new SimpleFilter(new WebAudioBufferSource(buffer), this.soundTouch, () =>
      this.ended(),
    );
    this.node = getWebAudioNode(context, this.filter, undefined, BUFFER_SIZE);
    this.gain = context.createGain();
    this.gain.connect(context.destination);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Seconds into the recording. */
  get currentTime(): number {
    return Math.min(this.duration, this.filter.sourcePosition / this.sampleRate);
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
    void this.context.resume();
  }

  pause() {
    if (!this.playing) return;
    this.node.disconnect();
    this.playing = false;
  }

  seek(seconds: number) {
    const clamped = Math.min(Math.max(0, seconds), this.duration);
    this.filter.sourcePosition = Math.round(clamped * this.sampleRate);
  }

  private ended() {
    // The node keeps asking for audio until it's disconnected; report the end once.
    if (!this.playing) return;
    this.pause();
    this.seek(0);
    this.onEnd();
  }
}
