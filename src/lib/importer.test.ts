import { describe, expect, it } from "vitest";

import { parseChordPro } from "./chordpro";
import { convertToChordPro, undotPlanningCenter } from "./importer";

describe("convertToChordPro", () => {
  it("merges a chord line into the lyric line below it by column", () => {
    const pasted = ["G                   D", "Take me down to the paradise city"].join("\n");
    expect(convertToChordPro(pasted)).toBe("[G]Take me down to the [D]paradise city");
  });

  it("snaps a chord sitting on the space before a word onto that word", () => {
    const pasted = ["G                  D", "Take me down to the paradise city"].join("\n");
    expect(convertToChordPro(pasted)).toBe("[G]Take me down to the [D]paradise city");
  });

  it("places chords mid-word and past the end of the lyric", () => {
    const pasted = ["  C        G        Am", "beautiful day"].join("\n");
    expect(convertToChordPro(pasted)).toBe("be[C]autiful d[G]ay       [Am]");
  });

  it("handles an Ultimate Guitar style song", () => {
    const pasted = `[Intro]
G  D  Em  C

[Verse 1]
G                 D
Hello darkness my old friend
Em                C
I've come to talk with you again

[Chorus]
C       G
And the vision
| Am | F | x2`;
    expect(convertToChordPro(pasted)).toBe(`{comment: Intro}
[G] [D] [Em] [C]

{comment: Verse 1}
[G]Hello darkness my [D]old friend
[Em]I've come to talk [C]with you again

{comment: Chorus}
[C]And the [G]vision
[*|] [Am] [*|] [F] [*|] [*x2]`);
  });

  it("handles a Cifra Club style song with labels and Brazilian chord names", () => {
    const pasted = `[Intro] C7M  Am7(9)  Dm7  G7(13)

[Primeira Parte]

C7M              Am7(9)
   Olha que coisa mais linda`;
    expect(convertToChordPro(pasted)).toBe(`{comment: Intro}
[C7M] [Am7(9)] [Dm7] [G7(13)]

{comment: Primeira Parte}

[C7M]   Olha que coisa [Am7(9)]mais linda`);
  });

  it("keeps tablature as a tab block", () => {
    const pasted = `e|-----0---|
B|---1-----|
G|-2-------|
Then some words`;
    expect(convertToChordPro(pasted)).toBe(`{start_of_tab}
e|-----0---|
B|---1-----|
G|-2-------|
{end_of_tab}
Then some words`);
  });

  it("does not treat a bar-line chord row as tablature", () => {
    expect(convertToChordPro("G | D | Em |")).toBe("[G] [*|] [D] [*|] [Em] [*|]");
  });

  it("does not mistake lyrics that start with note letters for chords", () => {
    const pasted = "A day in the life\nBe my baby";
    expect(convertToChordPro(pasted)).toBe(pasted);
  });

  it("keeps a chord line followed by a blank line as chords only", () => {
    expect(convertToChordPro("Am  G\n\nwords")).toBe("[Am] [G]\n\nwords");
  });

  it("strips Ultimate Guitar's raw [ch] markup", () => {
    const pasted = "[ch]G[/ch]      [ch]D[/ch]\nTake me down";
    expect(convertToChordPro(pasted)).toBe("[G]Take me [D]down");
  });

  it("turns brackets in lyrics into parentheses", () => {
    expect(convertToChordPro("G\nhey [yeah]")).toBe("[G]hey (yeah)");
  });

  it("leaves text that is already ChordPro untouched", () => {
    const chordPro = "{title: Song}\n[G]Take me down to the [D]paradise city";
    expect(convertToChordPro(chordPro)).toBe(chordPro);
  });

  it("produces ChordPro that parses back into the same chords", () => {
    const song = parseChordPro(convertToChordPro("G      D\nTake me down"));
    expect(song.lines).toEqual([
      {
        type: "lyrics",
        segments: [
          { chord: "G", text: "Take me " },
          { chord: "D", text: "down" },
        ],
      },
    ]);
  });
});

describe("convertToChordPro with Brazilian slash extensions", () => {
  it("treats A7/9 and D4/7 as chords, not bass notes", () => {
    const pasted = "A7/9           D4/7\nOlha que coisa mais linda";
    expect(convertToChordPro(pasted)).toBe("[A7/9]Olha que coisa [D4/7]mais linda");
  });
});

describe("convertToChordPro with force", () => {
  it("converts the remaining chord lines and keeps lines that are already ChordPro", () => {
    const mixed = [
      "{comment: Verse}",
      "[G]Take me down to the [D]paradise city",
      "[Em]Where the grass is [C]green",
      "Am            F",
      "And the girls are pretty",
      "{start_of_tab}",
      "e|--0--|",
      "{end_of_tab}",
    ].join("\n");
    expect(convertToChordPro(mixed)).toBe(mixed);
    expect(convertToChordPro(mixed, { force: true })).toBe(
      [
        "{comment: Verse}",
        "[G]Take me down to the [D]paradise city",
        "[Em]Where the grass is [C]green",
        "[Am]And the girls [F]are pretty",
        "{start_of_tab}",
        "e|--0--|",
        "{end_of_tab}",
      ].join("\n"),
    );
  });

  it("leaves fully converted text unchanged", () => {
    const done = "[G]Take me down\n[*x2] [Am]";
    expect(convertToChordPro(done, { force: true })).toBe(done);
  });
});

describe("convertToChordPro with text copied from Cifra Club", () => {
  const ZWSP = "​";

  it("ignores the zero-width space that starts every copied line", () => {
    const pasted = [`${ZWSP}G9          C6(9)`, `${ZWSP}Walking down the road`].join("\n");
    expect(convertToChordPro(pasted)).toBe("[G9]Walking down [C6(9)]the road");
  });

  it("treats non-breaking spaces as spaces", () => {
    expect(convertToChordPro("G9    D4\nHello there")).toBe("[G9]Hello [D4]there");
  });

  it("drops the tab pager text", () => {
    const pasted = ["Parte 1 de 4", "e|---0---|", "B|---1---|"].join("\n");
    expect(convertToChordPro(pasted)).toBe("{start_of_tab}\ne|---0---|\nB|---1---|\n{end_of_tab}");
  });

  it("reads chord rows wrapped in parentheses", () => {
    expect(convertToChordPro("( G9  C6(9)  G9/B )")).toBe("[*(] [G9] [C6(9)] [G9/B] [*)]");
  });
});

describe("convertToChordPro with text copied from Planning Center", () => {
  const pasted = `Verse.1
D
Walking.down.the.road,.my.friend
Bm
Every.light.is.shining.bright
A. G. D
Under.skies.of.blue.and.grey
Chorus
G. D. A. Bm
Oh,.oh,.here.we.go.again`;

  it("turns the periods Planning Center puts between words back into spaces", () => {
    expect(convertToChordPro(pasted)).toBe(`{comment: Verse 1}
[D]Walking down the road, my friend
[Bm]Every light is shining bright
[A] [G] [D]
Under skies of blue and grey
{comment: Chorus}
[G] [D] [A] [Bm]
Oh, oh, here we go again`);
  });

  it("fixes a song that was already pasted with the periods in it", () => {
    const saved =
      "Verse.1\n[D]Walking.down.the.road\n[Bm]Every.light.is.shining\n[A]Under.skies.of.blue";
    expect(convertToChordPro(saved, { force: true })).toBe(
      "{comment: Verse 1}\n[D]Walking down the road\n[Bm]Every light is shining\n[A]Under skies of blue",
    );
  });

  it("drops the period that pads the end of a chord line in a PDF", () => {
    // As the PDF import rebuilds it: chords in place, each space a period.
    const chart = [
      "...G",
      "Na.santa.expectativa",
      "....Am.",
      "De.uma.visitação",
      "..Am.................",
      "A.fome.que.humilha",
      "INTRO.:..Dm...Am...G4..G..",
      "Ou.será.amanhã.",
    ].join("\n");
    expect(convertToChordPro(undotPlanningCenter(chart))).toBe(
      [
        "Na [G]santa expectativa",
        "De u[Am]ma visitação",
        "A [Am]fome que humilha",
        "INTRO :  Dm   Am   G4  G",
        "Ou será amanhã.",
      ].join("\n"),
    );
  });

  it("keeps a one-word note in brackets with the chords above a lyric", () => {
    expect(convertToChordPro("   B (PAUSA)\nNa santa expectativa")).toBe(
      "Na [B]sa[*(PAUSA)]nta expectativa",
    );
  });

  it("leaves ordinary sentence periods alone", () => {
    const prose = "G\nI walked. You ran. We met.\nD\nThe end.";
    expect(convertToChordPro(prose)).toBe("[G]I walked. You ran. We met.\n[D]The end.");
  });
});

describe("convertToChordPro with section names on their own line", () => {
  it.each([
    ["Verse 2", "Verse 2"],
    ["Chorus:", "Chorus"],
    ["Pré-Refrão", "Pré-Refrão"],
    ["Pre-Chorus", "Pre-Chorus"],
    ["Ponte", "Ponte"],
    ["Intro", "Intro"],
  ])("reads %s as a section", (line, label) => {
    expect(convertToChordPro(`${line}\nG\nHello`)).toBe(`{comment: ${label}}\n[G]Hello`);
  });

  it("keeps a lyric that merely starts with a section word", () => {
    expect(convertToChordPro("Chorus of angels singing")).toBe("Chorus of angels singing");
  });
});

describe("convertToChordPro with a chord row before a section name", () => {
  it("keeps the chords as a row instead of putting them on the section name", () => {
    expect(convertToChordPro("G  D  A\nChorus\nEm\nUnder skies")).toBe(
      "[G] [D] [A]\n{comment: Chorus}\n[Em]Under skies",
    );
  });
});
