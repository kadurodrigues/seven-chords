import { describe, expect, it } from "vitest";

import { gigWhen, parseGigDate, positionForMove, type SetlistEntry } from "./setlists";

const entry = (id: string, position: number) => ({ id, position }) as SetlistEntry;
const entries = [entry("a", 1), entry("b", 2), entry("c", 3)];

describe("positionForMove", () => {
  it("moves up between the two entries before it", () => {
    expect(positionForMove(entries, 2, -1)).toBe(1.5);
  });

  it("moves to the front ahead of the first entry", () => {
    expect(positionForMove(entries, 1, -1)).toBe(0);
  });

  it("moves down between the two entries after it", () => {
    expect(positionForMove(entries, 0, 1)).toBe(2.5);
  });

  it("moves to the end after the last entry", () => {
    expect(positionForMove(entries, 1, 1)).toBe(4);
  });

  it("does nothing past either end", () => {
    expect(positionForMove(entries, 0, -1)).toBeNull();
    expect(positionForMove(entries, 2, 1)).toBeNull();
  });
});

describe("parseGigDate", () => {
  it("reads the date as a local day, not UTC midnight", () => {
    const date = parseGigDate("2026-11-20");
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 10, 20]);
  });
});

describe("gigWhen", () => {
  it.each([
    ["2026-10-27", "Today"],
    ["2026-10-28", "Tomorrow"],
    ["2026-10-30", "In 3 days"],
    ["2026-11-02", "In 6 days"],
    ["2026-10-26", "Played"],
  ])("%s is %s from 2026-10-27", (date, when) => {
    expect(gigWhen(date, "2026-10-27")).toBe(when);
  });

  it("counts calendar days across a daylight-saving change", () => {
    expect(gigWhen("2026-11-02", "2026-10-31")).toBe("In 2 days");
  });
});
