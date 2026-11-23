import { describe, expect, it } from "vitest";

import { groupByArtist, NO_ARTIST, type Song } from "./songs";

const song = (title: string, artist: string) => ({ id: title, title, artist }) as Song;

describe("groupByArtist", () => {
  it("groups by artist A–Z, ignoring case and accents, keeping the songs' order", () => {
    const groups = groupByArtist([
      song("Abba", "Fhop"),
      song("Brilha", "Aline Barros"),
      song("Céu", "fhop"),
      song("Deus", "Élvis"),
      song("Eu", "elvis"),
    ]);
    expect(groups.map((g) => [g.artist, g.songs.map((s) => s.title)])).toEqual([
      ["Aline Barros", ["Brilha"]],
      ["Élvis", ["Deus", "Eu"]],
      ["Fhop", ["Abba", "Céu"]],
    ]);
  });

  it("puts songs without an artist last", () => {
    const groups = groupByArtist([song("A", ""), song("B", "Zé"), song("C", "  ")]);
    expect(groups.map((g) => [g.artist, g.songs.length])).toEqual([
      ["Zé", 1],
      [NO_ARTIST, 2],
    ]);
  });

  it("is empty for no songs", () => {
    expect(groupByArtist([])).toEqual([]);
  });
});
