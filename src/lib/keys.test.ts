import { describe, expect, it } from "vitest";

import { keyOptions, nearest } from "./keys";

describe("keyOptions", () => {
  it("lists minor keys from the original, spelled like chord sites", () => {
    expect(keyOptions("Am").map((k) => k.name)).toEqual([
      "Am",
      "Bbm",
      "Bm",
      "Cm",
      "C#m",
      "Dm",
      "Ebm",
      "Em",
      "Fm",
      "F#m",
      "Gm",
      "G#m",
    ]);
  });

  it("lists major keys with flats where guitarists use them", () => {
    expect(keyOptions("G").map((k) => k.name)).toEqual([
      "G",
      "Ab",
      "A",
      "Bb",
      "B",
      "C",
      "C#",
      "D",
      "Eb",
      "E",
      "F",
      "F#",
    ]);
  });

  it("gives each key the nearer way round from the original", () => {
    expect(keyOptions("C").map((k) => k.transpose)).toEqual([
      0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1,
    ]);
  });

  it("is empty when the key isn't a chord", () => {
    expect(keyOptions("")).toEqual([]);
  });
});

describe("nearest", () => {
  it.each([
    [7, -5],
    [-7, 5],
    [12, 0],
    [-1, -1],
  ])("%i is %i", (input, output) => {
    expect(nearest(input)).toBe(output);
  });
});
