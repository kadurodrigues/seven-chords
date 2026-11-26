import { describe, expect, it } from "vitest";

import { songFromPdf, tempoFrom, type PdfText } from "./pdfLayout";

const CHAR = 8.4;
const LEFT = 36;

/** A fixed-width piece of text at a column, as Planning Center's PDFs place them. */
const mono = (str: string, column: number, y: number): PdfText => ({
  str,
  x: LEFT + column * CHAR,
  y,
  width: str.length * CHAR,
  monospace: true,
});
const sans = (str: string, x: number, y: number): PdfText => ({
  str,
  x,
  y,
  width: str.length * 7,
  monospace: false,
});

const page1 = {
  width: 612,
  items: [
    sans("Walking Home [D, 85 bpm, 4/4]", 51, 746),
    sans("[The Example Band] by Someone", 51, 728),
    sans("Intro, V1, C, B×2, E", 51, 709),
    mono("Verse.1", 0, 664),
    mono("D", 0, 649),
    mono("Walking.down.the.road", 0, 634),
    // Planning Center draws a lone period after each chord, where it lost a space.
    mono("G", 0, 620),
    mono(".", 1, 620),
    mono("D", 12, 620),
    mono(".", 13, 620),
    mono("A", 20, 620),
    mono(".", 21, 620),
    mono("Bm", 28, 620),
    mono("Oh,.oh,.oh,.here.we.go.again.today", 0, 605),
    mono("Instrumental", 0, 590),
    mono("G", 0, 575),
    mono(".", 1, 575),
    mono("D", 2, 575),
    mono(".", 3, 575),
    mono("A", 4, 575),
    // The empty line under an instrumental's chords comes out as periods.
    mono(".", 0, 560),
    mono(".", 2, 560),
    mono(".", 4, 560),
    mono("1", 62, 17),
  ],
};
const page2 = {
  width: 612,
  items: [
    sans("Walking Home", 51, 751),
    sans("- Intro, V1, C, B×2, E", 150, 751),
    mono("Chorus", 0, 700),
    mono("Em", 0, 685),
    mono("Under.skies.of.grey", 0, 670),
    sans("© 2026 Example Publishing", 261, 18),
    mono("2", 62, 17),
  ],
};

describe("songFromPdf", () => {
  const song = songFromPdf([page1, page2]);

  it("puts each chord back over its syllable by column", () => {
    expect(song.content).toContain("[G]Oh, oh, oh, [D]here we [A]go again [Bm]today");
  });

  it("reads title, key and artist from Planning Center's header", () => {
    expect(song).toMatchObject({ title: "Walking Home", key: "D", artist: "The Example Band" });
  });

  it("keeps the arrangement order and the sections, across pages", () => {
    expect(song.content).toBe(`{comment: Order: Intro, V1, C, B×2, E}

{comment: Verse 1}
[D]Walking down the road
[G]Oh, oh, oh, [D]here we [A]go again [Bm]today
{comment: Instrumental}
[G] [D] [A]
{comment: Chorus}
[Em]Under skies of grey`);
  });

  it("leaves out page numbers, the repeated header and the copyright line", () => {
    expect(song.content).not.toMatch(/^\d+$|©|- Intro/m);
  });

  it("explains when the PDF has no chord chart", () => {
    expect(() => songFromPdf([{ width: 612, items: [sans("Just prose", 51, 700)] }])).toThrow(
      /no line of chords/,
    );
  });
});

describe("tempoFrom", () => {
  it.each([
    ["Walking Home [D, 85 bpm, 4/4]", { bpm: 85, timeSignature: "4/4" }],
    ["Tom: A Andamento: 67 Andamento: 4/4", { bpm: 67, timeSignature: "4/4" }],
    ["Tempo: 72.5 6/8", { bpm: 72.5, timeSignature: "6/8" }],
    ["Página: 1/2", {}],
    ["Andamento: 7", {}],
  ])("reads %j", (text, tempo) => {
    expect(tempoFrom(text)).toEqual(tempo);
  });
});
