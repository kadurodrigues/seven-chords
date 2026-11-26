import { describe, expect, test } from "vitest";

import { RecordingPlayer, ShiftedPlayer } from "./shiftedPlayer";

const RATE = 44100;
const BLOCK = 4096;

/** A mono tone, shaped like the AudioBuffer the browser decodes. */
function tone(hz: number, seconds: number): AudioBuffer {
  const samples = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * hz * i) / RATE);
  return {
    duration: seconds,
    sampleRate: RATE,
    numberOfChannels: 1,
    length: samples.length,
    getChannelData: () => samples,
  } as unknown as AudioBuffer;
}

/**
 * Stands in for the browser's audio graph: `pull` asks the node for audio, as playback
 * does, and the audio clock moves on by what was played.
 */
function fakeContext() {
  let node: { onaudioprocess: (event: unknown) => void } | null = null;
  let connected = false;
  let clock = 0;
  const context = {
    get currentTime() {
      return clock;
    },
    sampleRate: RATE,
    destination: {},
    resume: async () => undefined,
    createGain: () => ({ gain: { value: 1 }, connect: () => undefined }),
    createScriptProcessor: () => {
      node = {
        connect: () => (connected = true),
        disconnect: () => (connected = false),
        addEventListener: () => undefined,
        dispatchEvent: () => true,
      } as unknown as typeof node;
      return node;
    },
  } as unknown as AudioContext;
  /** Pulls `blocks` blocks of output while connected; returns the left channel. */
  const pull = (blocks: number) => {
    const out: number[] = [];
    for (let b = 0; b < blocks && connected; b++) {
      const left = new Float32Array(BLOCK);
      const right = new Float32Array(BLOCK);
      node!.onaudioprocess({
        playbackTime: clock,
        outputBuffer: { getChannelData: (c: number) => (c === 0 ? left : right) },
      });
      clock += BLOCK / RATE;
      out.push(...left);
    }
    return out;
  };
  return { context, pull, isConnected: () => connected };
}

/** Frequency from upward zero crossings, skipping the start while the filter fills. */
function frequency(samples: number[]): number {
  const part = samples.slice(BLOCK * 2);
  let crossings = 0;
  for (let i = 1; i < part.length; i++) if (part[i - 1] < 0 && part[i] >= 0) crossings++;
  return crossings / (part.length / RATE);
}

describe("ShiftedPlayer", () => {
  test("plays the recording as it is at 0 semitones", () => {
    const { context, pull } = fakeContext();
    const player = new ShiftedPlayer(context, tone(440, 3), () => undefined);
    player.play();
    expect(frequency(pull(20))).toBeCloseTo(440, -1);
  });

  test("moves the pitch by semitones and keeps the tempo", () => {
    const { context, pull } = fakeContext();
    const player = new ShiftedPlayer(context, tone(440, 3), () => undefined);
    player.semitones = 2;
    player.play();
    // Two semitones up from A440 is B, about 494 Hz.
    expect(frequency(pull(20))).toBeCloseTo(440 * 2 ** (2 / 12), -1);
    // Twenty blocks of output used about twenty blocks of the recording.
    expect(player.currentTime).toBeGreaterThan((18 * BLOCK) / RATE);
    expect(player.currentTime).toBeLessThan((24 * BLOCK) / RATE);
  });

  test("tells the time heard, and picks up there after a pause", () => {
    const { context, pull } = fakeContext();
    const player = new ShiftedPlayer(context, tone(440, 3), () => undefined);
    player.play();
    pull(10);
    const heard = player.currentTime;
    // Ten blocks played, less what the filter kept back while it filled.
    expect(heard).toBeGreaterThan((8 * BLOCK) / RATE);
    expect(heard).toBeLessThanOrEqual((10 * BLOCK) / RATE);
    player.pause();
    expect(player.currentTime).toBeCloseTo(heard, 3);
  });

  test("pauses, seeks, and goes back to the start at the end", () => {
    const { context, pull, isConnected } = fakeContext();
    let ended = 0;
    const player = new ShiftedPlayer(context, tone(440, 1), () => ended++);
    player.play();
    pull(5);
    player.pause();
    expect(isConnected()).toBe(false);
    expect(player.isPlaying).toBe(false);

    player.seek(0.5);
    expect(player.currentTime).toBeCloseTo(0.5, 2);

    player.play();
    pull(100);
    expect(ended).toBe(1);
    expect(player.isPlaying).toBe(false);
    expect(player.currentTime).toBe(0);
  });

  test("reports paused state when AudioContext is interrupted mid-playback", () => {
    const listeners = new Set<() => void>();
    const base = fakeContext();
    let state: AudioContextState = "running";
    Object.defineProperty(base.context, "state", { get: () => state });
    Object.assign(base.context, {
      addEventListener: (_type: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) => listeners.delete(fn),
    });
    const changes: boolean[] = [];
    const player = new ShiftedPlayer(
      base.context,
      tone(440, 2),
      () => undefined,
      (p) => changes.push(p),
    );
    player.play();
    expect(player.isPlaying).toBe(true);

    state = "suspended";
    for (const fn of listeners) fn();
    expect(player.isPlaying).toBe(false);
    expect(base.isConnected()).toBe(false);
    expect(changes).toEqual([false]);
  });
});

describe("RecordingPlayer", () => {
  test("plays through native Audio at 0 semitones and switches to ShiftedPlayer when transposed", async () => {
    const originalAudio = globalThis.Audio;
    const originalAudioContext = globalThis.AudioContext;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;

    let decodeCalls = 0;
    const mediaListeners = new Map<string, Set<() => void>>();
    const fakeElement = {
      preload: "",
      src: "",
      duration: 120,
      currentTime: 0,
      volume: 1,
      muted: false,
      paused: true,
      ended: false,
      setAttribute: () => undefined,
      removeAttribute: () => undefined,
      load: () => undefined,
      addEventListener: (type: string, fn: () => void) => {
        if (!mediaListeners.has(type)) mediaListeners.set(type, new Set());
        mediaListeners.get(type)!.add(fn);
        if (type === "loadedmetadata") queueMicrotask(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        mediaListeners.get(type)?.delete(fn);
      },
      play: async () => {
        fakeElement.paused = false;
      },
      pause: () => {
        fakeElement.paused = true;
      },
    };

    const fake = fakeContext();
    Object.assign(fake.context, {
      state: "running",
      close: async () => undefined,
      decodeAudioData: async () => {
        decodeCalls++;
        return tone(440, 120);
      },
    });

    globalThis.Audio = function () {
      return fakeElement;
    } as unknown as typeof Audio;
    globalThis.AudioContext = function () {
      return fake.context;
    } as unknown as typeof AudioContext;
    URL.createObjectURL = () => "blob:test-song";
    URL.revokeObjectURL = () => undefined;

    try {
      const player = await RecordingPlayer.create(new Blob(["mp3"]), 0, {
        onEnd: () => undefined,
      });
      // At 0 semitones, ready immediately without decoding the full buffer.
      expect(decodeCalls).toBe(0);
      expect(player.duration).toBe(120);

      player.volume = 0;
      expect(fakeElement.muted).toBe(true);
      player.volume = 0.8;
      expect(fakeElement.muted).toBe(false);

      player.seek(32);
      player.play();
      expect(fakeElement.paused).toBe(false);
      expect(player.currentTime).toBe(32);

      // Shifting pitch lazily decodes once and resumes from 32 s.
      player.semitones = 2;
      await new Promise((r) => setTimeout(r, 10));
      expect(decodeCalls).toBe(1);
      expect(fakeElement.paused).toBe(true);
      expect(fake.isConnected()).toBe(true);
      expect(player.currentTime).toBeCloseTo(32, 1);

      player.destroy();
    } finally {
      globalThis.Audio = originalAudio;
      globalThis.AudioContext = originalAudioContext;
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });
});
