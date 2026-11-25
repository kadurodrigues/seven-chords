import { describe, expect, it } from "vitest";

import { songFromPdf, type PdfPage, type PdfShape, type PdfText } from "./pdfLayout";

// A chart as a chart app lays it out in an ordinary font: 13.6pt lyrics with bold
// chords 11.3pt above them, raised extensions in 10.2pt, and sharps drawn as shapes.
const LYRIC = 13.6;
const SMALL = 10.2;
/** Roughly how wide a letter is, so pieces placed one after another don't overlap. */
const LETTER = 6;

const text = (str: string, x: number, y: number, size = LYRIC): PdfText => ({
  str,
  x,
  y,
  width: str.length * LETTER * (size / LYRIC),
  size,
  monospace: false,
});
const raised = (str: string, x: number, chordY: number) => text(str, x, chordY + 2.8, SMALL);
const sharp = (x: number, chordY: number): PdfShape => ({
  x,
  y: chordY + 3,
  width: 3.3,
  height: 5.1,
});

/** Page one, left column: the header, then "Verse 1" with a note and two lines. */
function pageOne(): PdfPage {
  return {
    width: 612,
    shapes: [sharp(76, 600)],
    items: [
      text("Walking Home", 69, 720, 23),
      text("The Example Band", 69, 705, SMALL),
      text("Tom:", 382, 705, SMALL),
      text("D", 402, 705, SMALL),
      text("Página: 1/2", 500, 720, SMALL),
      // The arrangement order, as badges with raised repeat counts.
      text("V1", 73, 680, SMALL),
      text("C", 98, 680, SMALL),
      text("2", 103, 686, 8.5),
      text("V2", 123, 680, SMALL),
      // Verse 1, in the left column.
      text("V1", 73, 646, SMALL),
      text("VERSO 1", 90, 645, 14.75),
      text("Just the piano", 185, 631, 12.5),
      // "F", a drawn sharp, "m" and a raised "7" make F#m7, over "Walking".
      text("F", 70, 600),
      text("m", 81, 600),
      raised("7", 87.5, 600),
      text("Walk", 70, 588.7),
      text("ing", 94, 588.7),
      // "A" over "down", "sus" and "4" raised.
      text("A", 130, 600),
      raised("sus4", 136, 600),
      text("down", 130, 588.7),
      text("the road", 160, 588.7),
      // A line with a chord between two words, in the room the chart leaves.
      text("G", 70, 560),
      text("D", 125, 560),
      text("Oh", 70, 548.7),
      text("oh", 150, 548.7),
      // Verse 2 carries on at the top of the right column.
      text("VERSO 2", 352, 645, 14.75),
      text("E", 333, 620),
      text("Home", 333, 608.7),
      text("again", 380, 608.7),
      text("A", 333, 580),
      text("Back", 333, 568.7),
    ],
  };
}

/** Page two repeats the title small, with its page number, above more chords. */
function pageTwo(): PdfPage {
  return {
    width: 612,
    items: [
      text("Walking Home", 69, 726, 14.75),
      text("Página: 2/2", 500, 729, SMALL),
      text("REFRÃO", 90, 690, 14.75),
      text("Bm", 70, 660),
      text("Here", 70, 648.7),
      text("we go", 110, 648.7),
      text("G", 70, 630),
    ],
  };
}

describe("a chart in an ordinary font", () => {
  const song = songFromPdf([pageOne(), pageTwo()]);
  const lines = song.content.split("\n");

  it("reads title, artist and key from the header", () => {
    expect(song).toMatchObject({ title: "Walking Home", artist: "The Example Band", key: "D" });
    expect(song.content).not.toMatch(/Página|Tom:/);
  });

  it("keeps the arrangement order, with its repeats", () => {
    expect(lines[0]).toBe("{comment: Order: V1, C×2, V2}");
  });

  it("puts each chord before the letter it starts above, raised parts and sharps included", () => {
    expect(lines).toContain("[F#m7]Walking [Asus4]down the road");
  });

  it("puts a chord in the room between words before the next word", () => {
    expect(lines).toContain("[G]Oh [D]oh");
  });

  it("reads the left column, then the right, then the next page", () => {
    const at = (line: string) => lines.indexOf(line);
    expect(at("{comment: VERSO 1}")).toBeGreaterThan(0);
    expect(at("{comment: Just the piano}")).toBe(at("{comment: VERSO 1}") + 1);
    expect(at("{comment: VERSO 2}")).toBeGreaterThan(at("[G]Oh [D]oh"));
    expect(at("[E]Home again")).toBe(at("{comment: VERSO 2}") + 1);
    expect(at("[A]Back")).toBe(at("[E]Home again") + 1);
    expect(at("{comment: REFRÃO}")).toBeGreaterThan(at("[A]Back"));
    expect(lines.slice(-2)).toEqual(["[Bm]Here we go", "[G]"]);
  });

  it("writes drawn accidentals as flats in a flat key", () => {
    const flat = pageOne();
    flat.items = flat.items.map((item) =>
      item.str === "D" && item.y === 705
        ? { ...item, str: "F" }
        : item.str === "F" && item.y === 600
          ? { ...item, str: "B" }
          : item,
    );
    expect(songFromPdf([flat]).content).toContain("[Bbm7]Walking");
  });
});
