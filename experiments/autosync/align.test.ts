import { describe, expect, it } from "vitest";

import { align, score, similarity, words, type TimedWord } from "./align";

/** A transcript from "word@time" pairs, each word lasting 0.3 s. */
const sung = (spec: string): TimedWord[] =>
  spec.split(" ").map((pair) => {
    const [word, at] = pair.split("@");
    return { word: word!, start: Number(at), end: Number(at) + 0.3 };
  });

describe("align (experiment)", () => {
  it("normalizes words", () => {
    expect(words("Tão sublime, GLORIOSO!")).toEqual(["tao", "sublime", "glorioso"]);
    expect(similarity("glorioso", "gloriozo")).toBeGreaterThan(0.8);
    expect(similarity("tao", "ceu")).toBeLessThan(0.5);
  });

  it("places each line at its first sung word, despite mishearings", () => {
    const lines = [
      { line: 1, text: "Tão sublime, glorioso" },
      { line: 3, text: "Tua presença é mais desejável" },
    ];
    const transcript = sung(
      "tao@10 sublime@10.4 gloriozo@10.9 tua@14 presenca@14.3 e@14.8 mais@15 desejavel@15.3",
    );
    expect(align(lines, transcript)).toEqual([
      { t: 10, line: 1 },
      { t: 14, line: 3 },
    ]);
  });

  it("finds a chorus written once but sung twice", () => {
    const lines = [
      { line: 1, text: "Verse words here now" },
      { line: 2, text: "Chorus line sung loud" },
    ];
    const transcript = sung(
      "verse@5 words@5.3 here@5.6 now@5.9 chorus@10 line@10.3 sung@10.6 loud@10.9 chorus@30 line@30.3 sung@30.6 loud@30.9",
    );
    expect(align(lines, transcript)).toEqual([
      { t: 5, line: 1 },
      { t: 10, line: 2 },
      { t: 30, line: 2 },
    ]);
  });

  it("scores automatic marks against hand-placed ones", () => {
    const result = score(
      [
        { t: 10.2, line: 1 },
        { t: 20, line: 2 },
        { t: 50, line: 4 },
      ],
      [
        { t: 10, line: 1 },
        { t: 21.5, line: 2 },
        { t: 40, line: 3 },
        { t: 5, line: 0 }, // an instrumental row
      ],
      new Set([1, 2, 3, 4]),
    );
    expect(result).toMatchObject({
      marks: 3,
      within05: 1,
      within1: 1,
      within2: 2,
      extra: 1,
      instrumental: 1,
    });
  });
});
