import { describe, expect, it } from "vitest";

import { beatsBetween, beatsPerBar, fitTaps, medleyGrids, steadyGrid } from "./click";
import { readYouTubeParts } from "./youtube";

describe("beatsBetween", () => {
  it("clicks on the grid from beat 1, accenting each bar's first beat", () => {
    // 120 BPM: a beat every half second; beat 1 at 0.2s.
    const beats = beatsBetween(steadyGrid(120, 0.2, 4), 0, 2.5);
    expect(beats.map((b) => b.time)).toEqual([0.2, 0.7, 1.2, 1.7, 2.2]);
    expect(beats.map((b) => b.index)).toEqual([0, 1, 2, 3, 0]);
    expect(beats.map((b) => b.accent)).toEqual([true, false, false, false, true]);
  });

  it("counts bars back from beat 1 too, for a pickup before it", () => {
    const beats = beatsBetween(steadyGrid(60, 3, 3), 0, 3.5);
    expect(beats.map((b) => [b.time, b.index])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 0],
    ]);
  });

  it("takes a beat at the start of the window but not at its end", () => {
    expect(beatsBetween(steadyGrid(60, 0, 4), 1, 2).map((b) => b.time)).toEqual([1]);
  });

  it("clicks 6/8 in six", () => {
    expect(beatsPerBar("6/8")).toBe(6);
    expect(beatsPerBar("3/4")).toBe(3);
  });
});

describe("medleyGrids", () => {
  const link = (id: string) => `https://youtu.be/${id}`;
  // A to 4:32 at 80 BPM, then B from 2:32 (the medley's 4:32) at the song's tempo,
  // with its beat 1 a quarter second in.
  const parts = readYouTubeParts([
    { url: link("aaaaaaaaaaa"), start: 0, end: 272, name: "", bpm: 80 },
    { url: link("bbbbbbbbbbb"), start: 152, end: null, name: "", beat_one: 152.25 },
  ]);

  it("gives each video its own tempo and beat 1 on the medley's timeline", () => {
    const grids = medleyGrids(parts, 120, 4);
    expect(grids.map((g) => [g.from, g.to, g.bpm, g.beatOne])).toEqual([
      [-Infinity, 272, 80, 0],
      [272, Infinity, 120, 272.25],
    ]);
  });

  it("starts the next video's bar on its own beat 1", () => {
    const beats = beatsBetween(medleyGrids(parts, 120, 4), 271, 273);
    expect(beats.map((b) => [b.time, b.accent])).toEqual([
      [271.5, false],
      [272.25, true],
      [272.75, false],
    ]);
  });
});

describe("fitTaps", () => {
  it("needs three taps", () => {
    expect(fitTaps([1, 1.5])).toBeNull();
  });

  it("finds a whole tempo and beat 1 from uneven taps", () => {
    // About 100 BPM (0.6s), a little early and late, from 10.0s.
    const fit = fitTaps([10.02, 10.58, 11.21, 11.79, 12.41]);
    expect(fit?.bpm).toBe(100);
    expect(fit?.beatOne).toBeCloseTo(10.0, 1);
  });

  it("ignores taps that go back in time", () => {
    expect(fitTaps([3, 2, 1])).toBeNull();
  });
});
