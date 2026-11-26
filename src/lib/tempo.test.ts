import { describe, expect, it } from "vitest";

import { detectTempo } from "./tempo";

const RATE = 22050;

/** A drum loop: kick on 1, a tom on 3, snare on 2 and 4, hi-hat on every eighth, and hiss. */
function drums(bpm: number, firstBeat: number, seconds: number, perBar = 4): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < out.length; i++) out[i] = noise() * 0.02;
  const add = (at: number, length: number, sound: (t: number) => number) => {
    const start = Math.round(at * RATE);
    for (let i = 0; i < length * RATE && start + i < out.length; i++) {
      if (start + i >= 0) out[start + i]! += sound(i / RATE);
    }
  };
  const beat = 60 / bpm;
  for (let k = 0; firstBeat + k * beat < seconds; k++) {
    const at = firstBeat + k * beat;
    const inBar = k % perBar;
    if (inBar === 0) add(at, 0.25, (t) => Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 14));
    else if (perBar === 4 && inBar === 2)
      add(at, 0.2, (t) => Math.sin(2 * Math.PI * 200 * t) * Math.exp(-t * 20) * 0.5);
    else add(at, 0.15, (t) => noise() * 0.3 * Math.exp(-t * 30));
    // Every drum starts with the stick's click, as real ones do.
    add(at, 0.01, (t) => noise() * 0.4 * Math.exp(-t * 400));
    for (const eighth of [0, 0.5])
      add(at + eighth * beat, 0.04, (t) => noise() * 0.15 * Math.exp(-t * 120));
  }
  return out;
}

describe("detectTempo", () => {
  it.each([
    [97, 1.234],
    [128, 0.05],
    [150, 2],
  ])("finds %d BPM and beat 1 at %ds", (bpm, beatOne) => {
    const found = detectTempo(drums(bpm, beatOne, 40), RATE, 4, 20);
    expect(found?.bpm).toBe(bpm);
    // A beat 1 near where it's being listened to, to within 2/100 of a second.
    const bar = (4 * 60) / bpm;
    const off = (((found!.beatOne - beatOne) % bar) + bar) % bar;
    expect(Math.min(off, bar - off)).toBeLessThan(0.02);
    expect(Math.abs(found!.beatOne - 20)).toBeLessThanOrEqual(bar / 2 + 0.01);
  });

  it("finds a slow song's tempo, or double it with eighth notes (the card halves it)", () => {
    const found = detectTempo(drums(67, 0.4, 40), RATE);
    expect([67, 134]).toContain(found?.bpm);
    const beat = 60 / found!.bpm;
    const off = (((found!.beatOne - 0.4) % beat) + beat) % beat;
    expect(Math.min(off, beat - off)).toBeLessThan(0.02);
  });

  it("finds a tempo that isn't a whole number (or double it)", () => {
    const bpm = detectTempo(drums(92.5, 0.3, 60), RATE)!.bpm;
    expect(bpm > 120 ? bpm / 2 : bpm).toBeCloseTo(92.5, 0);
  });

  it("finds nothing in hiss, or in a recording too short", () => {
    expect(detectTempo(drums(100, 999, 30), RATE)).toBeNull();
    expect(detectTempo(drums(100, 0, 3), RATE)).toBeNull();
  });
});
