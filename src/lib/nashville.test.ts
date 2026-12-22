import { describe, expect, it } from "vitest";

import { nashvilleNumbers } from "./nashville";

const chords = (key: string) => nashvilleNumbers(key).map((n) => n.chord);

describe("nashvilleNumbers", () => {
  it("numbers the chords of a major key", () => {
    expect(chords("D")).toEqual(["D", "Em", "F#m", "G", "A", "Bm", "C#dim"]);
    expect(chords("C")).toEqual(["C", "Dm", "Em", "F", "G", "Am", "Bdim"]);
    expect(nashvilleNumbers("D")[0]).toEqual({ number: 1, chord: "D" });
  });

  it("spells each key with its own sharps or flats", () => {
    expect(chords("F")).toEqual(["F", "Gm", "Am", "Bb", "C", "Dm", "Edim"]);
    expect(chords("Eb")).toEqual(["Eb", "Fm", "Gm", "Ab", "Bb", "Cm", "Ddim"]);
    expect(chords("B")).toEqual(["B", "C#m", "D#m", "E", "F#", "G#m", "A#dim"]);
  });

  it("writes E# as F and B# as C", () => {
    expect(chords("C#")).toEqual(["C#", "D#m", "Fm", "F#", "G#", "A#m", "Cdim"]);
    expect(chords("F#")).toEqual(["F#", "G#m", "A#m", "B", "C#", "D#m", "Fdim"]);
  });

  it("starts a minor key on its minor chord", () => {
    expect(chords("Am")).toEqual(["Am", "Bdim", "C", "Dm", "Em", "F", "G"]);
    expect(chords("F#m")).toEqual(["F#m", "G#dim", "A", "Bm", "C#m", "D", "E"]);
    expect(chords("Dm")).toEqual(["Dm", "Edim", "F", "Gm", "Am", "Bb", "C"]);
  });

  it("reads the key from a chord with extensions", () => {
    expect(chords("D7M")[3]).toBe("G");
    expect(chords("Em7")[2]).toBe("G");
  });

  it("is empty without a key", () => {
    expect(nashvilleNumbers("")).toEqual([]);
    expect(nashvilleNumbers("Hello")).toEqual([]);
  });
});
