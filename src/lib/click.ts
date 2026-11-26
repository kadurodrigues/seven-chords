// A click track for rehearsing: a metronome on its own, or locked to the song's
// recording (audio file or YouTube) so it clicks on the recording's beat.
//
// The beat is a steady grid: a tempo, a time where a bar starts ("beat 1"), and the
// beats in a bar. Following a recording works for songs recorded to a click, as
// most studio tracks are; a live recording whose tempo drifts slowly comes apart.

import { partOffsets, type YouTubePart } from "./youtube";

export const TIME_SIGNATURES = ["4/4", "3/4", "2/4", "6/8"] as const;
export type TimeSignature = (typeof TIME_SIGNATURES)[number];

export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const DEFAULT_BPM = 100;

export function readTimeSignature(saved: unknown): TimeSignature {
  return TIME_SIGNATURES.find((s) => s === saved) ?? "4/4";
}

/** Clicks in a bar: the top number (6/8 clicks every eighth note). */
export function beatsPerBar(signature: TimeSignature): number {
  return Number(signature.split("/")[0]);
}

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm * 10) / 10));
}

/** A stretch of the timeline with a steady beat, e.g. one video of a medley. */
export interface Grid {
  from: number;
  to: number;
  bpm: number;
  /** A time at which a bar starts. */
  beatOne: number;
  perBar: number;
}

export interface Beat {
  time: number;
  /** The first beat of a bar. */
  accent: boolean;
  /** Which beat of the bar, from 0. */
  index: number;
}

/** The beats at or after `from` and before `to`. */
export function beatsBetween(grids: Grid[], from: number, to: number): Beat[] {
  const beats: Beat[] = [];
  for (const grid of grids) {
    const start = Math.max(from, grid.from);
    const end = Math.min(to, grid.to);
    if (start >= end || grid.bpm <= 0) continue;
    const period = 60 / grid.bpm;
    for (let n = Math.ceil((start - grid.beatOne) / period - 1e-9); ; n++) {
      const time = grid.beatOne + n * period;
      if (time >= end) break;
      const index = ((n % grid.perBar) + grid.perBar) % grid.perBar;
      beats.push({ time, accent: index === 0, index });
    }
  }
  return beats.sort((a, b) => a.time - b.time);
}

/** The beat of a recording in one tempo, from its beat 1 on. */
export function steadyGrid(bpm: number, beatOne: number, perBar: number): Grid[] {
  return [{ from: -Infinity, to: Infinity, bpm, beatOne, perBar }];
}

/**
 * A medley's beat: each video in its own tempo (or the song's), starting its bar
 * where its beat 1 is, by default where the video starts playing.
 */
export function medleyGrids(parts: YouTubePart[], songBpm: number, perBar: number): Grid[] {
  const offsets = partOffsets(parts);
  return parts.map((part, i) => ({
    from: i === 0 ? -Infinity : offsets[i]! + part.start,
    to: part.end === null || i === parts.length - 1 ? Infinity : offsets[i]! + part.end,
    bpm: part.bpm ?? songBpm,
    beatOne: offsets[i]! + (part.beatOne ?? part.start),
    perBar,
  }));
}

/** Where the click takes its time from: a recording, or its own clock. */
export interface ClickClock {
  /** Seconds on the timeline the beat grid is in. */
  time: number;
  playing: boolean;
}

/**
 * Maps a player's time onto the audio clock. Players report their time late, held
 * or in steps (YouTube's moves a few times a second), so a single reading can't be
 * trusted: the freshest of the last couple of seconds is, and the mapping eases
 * towards it rather than jumping. A reading far from where the player should be is
 * a seek; until the time moves (after starting or seeking, while it buffers) there's
 * nothing to follow yet.
 */
export class PlayerClock {
  /** Audio clock minus player time; null until the player's time is moving. */
  offset: number | null = null;
  private held: number | null = null;
  private readings: { at: number; estimate: number }[] = [];

  /** "waiting" until it's moving, "started" the first time it is, then "steady". */
  read(now: number, time: number): "waiting" | "started" | "steady" {
    if (this.offset === null) {
      if (this.held === null || time === this.held) {
        this.held = time;
        return "waiting";
      }
      this.offset = now - time;
      this.readings = [{ at: now, estimate: this.offset }];
      return "started";
    }
    if (Math.abs(time - (now - this.offset)) > SEEK) {
      this.forget();
      this.held = time;
      return "waiting";
    }
    this.readings.push({ at: now, estimate: now - time });
    while (this.readings.length > 1 && this.readings[0]!.at < now - FRESH) this.readings.shift();
    const freshest = Math.min(...this.readings.map((r) => r.estimate));
    this.offset += (freshest - this.offset) * 0.2;
    return "steady";
  }

  forget() {
    this.offset = null;
    this.held = null;
    this.readings = [];
  }
}

/** A player's time this far from where it should be is a seek. */
const SEEK = 0.6;
/** How far back readings count towards the freshest. */
const FRESH = 2;
const LOOKAHEAD = 0.15;
const TICK_MS = 25;

/**
 * Plays the clicks with Web Audio, scheduled a little ahead so they keep time even
 * when the page is busy. Each tick reads where the recording is and maps the beats
 * coming up onto the audio clock; a recording's time is read with some jitter, so
 * the mapping is smoothed, and redone at once after a seek or a stall.
 */
export class ClickEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly playerClock = new PlayerClock();
  private scheduledTo = -Infinity;
  private pending: ReturnType<typeof setTimeout>[] = [];
  private volume = 0.8;

  private readonly clock: () => ClickClock;
  private readonly grids: () => Grid[];
  private readonly onBeat: (beat: Beat | null) => void;

  constructor(clock: () => ClickClock, grids: () => Grid[], onBeat: (beat: Beat | null) => void) {
    this.clock = clock;
    this.grids = grids;
    this.onBeat = onBeat;
  }

  /** Must run from a tap the first time: browsers only start audio for one. */
  unlock() {
    if (!this.ctx) {
      // On iPhone, plays even with the silent switch on, like the recording.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(this.ctx.destination);
      // A silent sound wakes the output now, so the first click isn't late.
      const wake = this.ctx.createBufferSource();
      wake.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      wake.connect(this.ctx.destination);
      wake.start();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** The audio clock, for a click with no recording to follow. */
  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.out) this.out.gain.value = volume;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.reset();
  }

  /** Forgets what's scheduled, e.g. when the beat changes. Clicks already queued still sound. */
  reset() {
    this.playerClock.forget();
    this.scheduledTo = -Infinity;
    for (const t of this.pending) clearTimeout(t);
    this.pending = [];
    this.onBeat(null);
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
    this.out = null;
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const { time, playing } = this.clock();
    if (!playing) {
      if (this.scheduledTo !== -Infinity || this.playerClock.offset !== null) this.reset();
      return;
    }
    const now = ctx.currentTime;
    const state = this.playerClock.read(now, time);
    if (state === "waiting") {
      this.scheduledTo = -Infinity;
      return;
    }
    if (state === "started") this.scheduledTo = time;
    const offset = this.playerClock.offset!;
    // Where the player is by the audio clock, smoothed: its own reading can be stale.
    const smooth = now - offset;
    const until = smooth + LOOKAHEAD;
    for (const beat of beatsBetween(
      this.grids(),
      Math.max(this.scheduledTo, smooth - 0.02),
      until,
    )) {
      const at = beat.time + offset;
      if (at < now - 0.01) continue;
      this.click(Math.max(at, now), beat.accent);
      const timer = setTimeout(
        () => {
          this.pending = this.pending.filter((t) => t !== timer);
          this.onBeat(beat);
        },
        Math.max(0, (at - now) * 1000),
      );
      this.pending.push(timer);
    }
    this.scheduledTo = until;
  }

  /** A short wooden tick; higher on beat 1. */
  private click(at: number, accent: boolean) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.value = accent ? 1600 : 1000;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(accent ? 1 : 0.6, at + 0.002);
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    osc.connect(env).connect(this.out!);
    osc.start(at);
    osc.stop(at + 0.06);
  }
}
