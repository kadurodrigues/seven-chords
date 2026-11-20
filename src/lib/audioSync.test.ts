import { describe, expect, it } from "vitest";

import { readSyncPoints, remapSyncPoints, syncedPosition, timeForLine } from "./audioSync";

// Line n's top is at n * 100 on the page; the sheet runs from 0 to 1000.
const top = (line: number) => line * 100;
const at = (time: number, points: { t: number; line: number }[], duration = 100) =>
  syncedPosition(time, duration, points, top, 0, 1000);

describe("syncedPosition", () => {
  it("moves evenly through the whole sheet with no marks", () => {
    expect(at(0, [])).toBe(0);
    expect(at(25, [])).toBe(250);
    expect(at(100, [])).toBe(1000);
  });

  it("moves evenly between marks", () => {
    const points = [
      { t: 20, line: 1 },
      { t: 40, line: 5 },
    ];
    expect(at(10, points)).toBe(50);
    expect(at(20, points)).toBe(100);
    expect(at(30, points)).toBe(300);
    expect(at(40, points)).toBe(500);
    // From the last mark to the bottom of the sheet at the end of the audio.
    expect(at(70, points)).toBe(750);
  });

  it("starts on a line marked at the very start", () => {
    expect(at(0, [{ t: 0, line: 2 }])).toBe(200);
  });

  it("waits on a line until a jump back up the page", () => {
    const points = [
      { t: 10, line: 6 },
      { t: 30, line: 2 },
    ];
    expect(at(20, points)).toBe(600);
    expect(at(30, points)).toBe(200);
  });

  it("stays at the bottom past the end", () => {
    expect(at(150, [{ t: 20, line: 1 }])).toBe(1000);
  });
});

describe("readSyncPoints", () => {
  it("keeps valid marks in time order", () => {
    expect(
      readSyncPoints([
        { t: 5.123, line: 3 },
        { t: 1, line: 1 },
        { t: "x", line: 2 },
        { t: 2, line: -1 },
      ]),
    ).toEqual([
      { t: 1, line: 1 },
      { t: 5.12, line: 3 },
    ]);
  });

  it("reads anything else as no marks", () => {
    expect(readSyncPoints(undefined)).toEqual([]);
    expect(readSyncPoints({})).toEqual([]);
  });
});

describe("remapSyncPoints", () => {
  const song = "{c: Verse}\n[G]One line\n[C]Two line\n\n{c: Chorus}\n[D]Three line";

  it("moves marks with their lines when lines are added above", () => {
    const edited = "{c: Intro}\n[G] [C]\n\n" + song;
    expect(
      remapSyncPoints(song, edited, [
        { t: 1, line: 1 },
        { t: 9, line: 5 },
      ]),
    ).toEqual([
      { t: 1, line: 4 },
      { t: 9, line: 8 },
    ]);
  });

  it("drops marks on lines that were removed or changed", () => {
    const edited = song.replace("[C]Two line\n", "[C]Two lines\n");
    expect(
      remapSyncPoints(song, edited, [
        { t: 1, line: 1 },
        { t: 4, line: 2 },
        { t: 9, line: 5 },
      ]),
    ).toEqual([
      { t: 1, line: 1 },
      { t: 9, line: 5 },
    ]);
  });
});

describe("timeForLine", () => {
  const points = [
    { t: 12.5, line: 1 },
    { t: 45, line: 4 },
    { t: 105, line: 4 },
  ];

  it("returns null for unmarked lines and the timestamp for marked lines", () => {
    expect(timeForLine(0, points)).toBeNull();
    expect(timeForLine(1, points)).toBe(12.5);
    expect(timeForLine(4, points)).toBe(45);
  });

  it("cycles through multiple marks on a repeated line when tapped again nearby", () => {
    expect(timeForLine(4, points, 46, true)).toBe(105);
    expect(timeForLine(4, points, 106, true)).toBe(45);
    expect(timeForLine(4, points, 70, true)).toBe(45);
  });
});
