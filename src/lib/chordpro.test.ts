import { describe, expect, it } from "vitest";

import { guessKey, parseChordPro, songChords, transposeSong } from "./chordpro";

describe("parseChordPro", () => {
  it("reads metadata, sections, lyrics, chord rows and tabs", () => {
    const song = parseChordPro(`{title: Wonderwall}
{artist: Oasis}
{key: F#m}

{comment: Verse}
To[Em7]day is gonna be the day
[Em7] [G] [*(2x)]
{sot}
e|--3--|
{eot}`);

    expect(song.meta).toEqual({ title: "Wonderwall", artist: "Oasis", key: "F#m" });
    expect(song.lines).toEqual([
      { type: "section", label: "Verse" },
      {
        type: "lyrics",
        segments: [{ text: "To" }, { chord: "Em7", text: "day is gonna be the day" }],
      },
      {
        type: "chords",
        segments: [
          { chord: "Em7", text: " " },
          { chord: "G", text: " " },
          { annotation: "(2x)", text: "" },
        ],
      },
      { type: "tab", lines: ["e|--3--|"] },
    ]);
  });

  it("collapses blank lines and labels start_of_chorus", () => {
    const song = parseChordPro("a\n\n\n\n{soc}\nb\n\n");
    expect(song.lines.map((l) => l.type)).toEqual(["lyrics", "empty", "section", "lyrics"]);
    expect(song.lines[2]).toEqual({ type: "section", label: "Chorus" });
  });
});

describe("songChords", () => {
  it("lists distinct chords in order of first appearance", () => {
    const song = parseChordPro("[G]a [D]b [G]c\n[Em] [D] [*x2]");
    expect(songChords(song)).toEqual(["G", "D", "Em"]);
  });
});

describe("transposeSong", () => {
  it("transposes chords and key but not annotations", () => {
    const song = transposeSong(parseChordPro("{key: G}\n[G]a [*x2]"), 2);
    expect(song.meta.key).toBe("A");
    expect(song.lines[0]).toEqual({
      type: "lyrics",
      segments: [
        { chord: "A", text: "a " },
        { annotation: "x2", text: "" },
      ],
    });
  });
});

describe("guessKey", () => {
  it.each([
    ["[G]a [D]b", "G"],
    ["{c: Intro}\n[F#m7]a [E]b", "F#m"],
    ["[Cmaj7]a", "C"],
    ["[Bbm(add9)]a", "Bbm"],
    ["no chords", ""],
  ])("guesses %j as %j", (content, key) => {
    expect(guessKey(parseChordPro(content))).toBe(key);
  });
});
