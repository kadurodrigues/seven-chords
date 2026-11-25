import { describe, expect, it } from "vitest";

import { capoLabel, capoOptions, capoShape, suggestedCapo } from "./capo";

describe("capoShape", () => {
  it("finds the shapes a few half steps down", () => {
    expect(capoShape("F#m", 2)).toBe("Em");
    expect(capoShape("F#m", 4)).toBe("Dm");
    expect(capoShape("F#m", 9)).toBe("Am");
    expect(capoShape("Bb", 1)).toBe("A");
    expect(capoShape("Bb", 3)).toBe("G");
    expect(capoShape("Gbm", 0)).toBe("F#m");
  });

  it("reads a key written as a chord, and nothing else", () => {
    expect(capoShape("Am7", 0)).toBe("Am");
    expect(capoShape("Cmaj7", 3)).toBe("A");
    expect(capoShape("", 2)).toBeNull();
    expect(capoShape("hello", 2)).toBeNull();
  });
});

describe("capoOptions", () => {
  it("lists every fret with its shape, marking the open-chord ones", () => {
    const options = capoOptions("F#m");
    expect(options).toHaveLength(12);
    expect(options.filter((o) => o.easy).map((o) => [o.capo, o.shape])).toEqual([
      [2, "Em"],
      [4, "Dm"],
      [9, "Am"],
    ]);
    expect(capoOptions("")).toEqual([]);
  });

  it("suggests the lowest fret with open-chord shapes", () => {
    expect(suggestedCapo(capoOptions("F#m"))?.capo).toBe(2);
    expect(suggestedCapo(capoOptions("G"))?.capo).toBe(0);
    expect(
      capoOptions("Bb")
        .filter((o) => o.easy)
        .map((o) => `${o.shape} ${o.capo}`),
    ).toEqual(["A 1", "G 3", "E 6", "D 8", "C 10"]);
  });
});

describe("capoLabel", () => {
  it("says the shape when the key is known", () => {
    expect(capoLabel("F#m", 2)).toBe("Capo 2 · Em shape");
    expect(capoLabel("", 2)).toBe("Capo 2nd fret");
    expect(capoLabel("F#m", 0)).toBe("No capo");
  });
});
