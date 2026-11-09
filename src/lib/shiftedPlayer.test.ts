import { describe, expect, test } from "vitest";

import { ShiftedPlayer } from "./shiftedPlayer";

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

/** Stands in for the browser's audio graph: `pull` asks the node for audio, as playback does. */
function fakeContext() {
  let node: { onaudioprocess: (event: unknown) => void } | null = null;
  let connected = false;
  const context = {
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
        outputBuffer: { getChannelData: (c: number) => (c === 0 ? left : right) },
      });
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
});
