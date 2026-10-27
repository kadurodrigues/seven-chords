import { describe, expect, it } from "vitest";

import { isChord, parseChord, transposeChord } from "./chords";

describe("isChord", () => {
  it.each([
    "C",
    "Am",
    "F#m7",
    "Bb",
    "Dsus4",
    "G/B",
    "C7M",
    "Am7(9)",
    "Bm7(b5)",
    "E7(9-)",
    "C°",
    "Gadd9",
    "A5",
    "Ebmaj7",
    "F#m/E",
    "C(add9)",
    "Bø",
  ])("accepts %s", (symbol) => expect(isChord(symbol)).toBe(true));

  it.each(["And", "Be", "Day", "Go", "Easy", "Am(", "H", "Cmaj7)", "x2", "|", "Got"])(
    "rejects %s",
    (word) => expect(isChord(word)).toBe(false),
  );
});

describe("parseChord", () => {
  it("splits root, quality and bass", () => {
    expect(parseChord("F#m7/C#")).toEqual({ root: "F#", quality: "m7", bass: "C#" });
  });

  it("reads a slash before a number as an extension, not a bass note", () => {
    expect(parseChord("A7/9")).toEqual({ root: "A", quality: "7/9", bass: undefined });
  });
});

describe("transposeChord", () => {
  it("moves root and bass", () => {
    expect(transposeChord("G/B", 2)).toBe("A/C#");
    expect(transposeChord("Am7(9)", -2)).toBe("Gm7(9)");
  });

  it("wraps around the octave", () => {
    expect(transposeChord("B", 1)).toBe("C");
    expect(transposeChord("C", -1)).toBe("B");
  });

  it("keeps the original accidental style", () => {
    expect(transposeChord("Bb", 1)).toBe("B");
    expect(transposeChord("Eb", 1)).toBe("E");
    expect(transposeChord("Bb", 3)).toBe("Db");
    expect(transposeChord("F#", 3)).toBe("A");
    expect(transposeChord("C#m", 1)).toBe("Dm");
    expect(transposeChord("C#m", 2)).toBe("D#m");
  });

  it("uses the common spelling from natural roots", () => {
    expect(transposeChord("A", 1)).toBe("Bb");
    expect(transposeChord("E", 2)).toBe("F#");
  });

  it("spells the bass note like the root", () => {
    expect(transposeChord("G9/B", -1)).toBe("F#9/A#");
    expect(transposeChord("D4/A", -1)).toBe("C#4/G#");
    expect(transposeChord("Em7(11)/B", -1)).toBe("Ebm7(11)/Bb");
    expect(transposeChord("C/E", 2)).toBe("D/F#");
  });

  it("leaves non-chords alone", () => {
    expect(transposeChord("(2x)", 3)).toBe("(2x)");
  });
});
