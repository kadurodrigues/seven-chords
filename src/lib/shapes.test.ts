import { describe, expect, it } from "vitest";

import { findShape } from "./shapes";

describe("findShape", () => {
  it("finds open chords", () => {
    expect(findShape("C")?.frets).toEqual([-1, 3, 2, 0, 1, 0]);
    expect(findShape("Em")?.frets).toEqual([0, 2, 2, 0, 0, 0]);
  });

  it("maps enharmonic roots onto chords-db's names", () => {
    expect(findShape("Db")).toEqual(findShape("C#"));
    expect(findShape("A#m")).toEqual(findShape("Bbm"));
    expect(findShape("Gb7")).toEqual(findShape("F#7"));
  });

  it.each([
    ["C7M", "Cmaj7"],
    ["Am7(9)", "Am9"],
    ["Bm7(b5)", "Bm7b5"],
    ["Bø", "Bm7b5"],
    ["E7(9-)", "E7b9"],
    ["G°", "Gdim"],
    ["Dsus", "Dsus4"],
    ["C(add9)", "Cadd9"],
    ["A5", "A"],
    ["A7/9", "A9"],
    ["E7/4", "E7sus4"],
    ["F7M/9", "Fmaj9"],
    ["Am7/11", "Am11"],
  ])("reads %s as %s", (written, standard) => {
    expect(findShape(written)).not.toBeNull();
    expect(findShape(written)).toEqual(findShape(standard));
  });

  it("uses chords-db's slash chords, or falls back to the plain chord", () => {
    expect(findShape("C/E")?.frets).not.toEqual(findShape("C")?.frets);
    expect(findShape("Am/F#")).toEqual(findShape("Am"));
  });

  it("falls back to a simpler shape for exotic extensions", () => {
    expect(findShape("G7(b13)")).toEqual(findShape("G7"));
    expect(findShape("Fm7(11)")).toEqual(findShape("Fm11"));
  });

  it("returns null for non-chords", () => {
    expect(findShape("x2")).toBeNull();
  });
});
