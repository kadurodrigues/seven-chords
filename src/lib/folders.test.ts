import { describe, expect, it } from "vitest";

import {
  folderChanges,
  folderCounts,
  folderNameProblem,
  songsInFolder,
  sortFolders,
  type Folder,
  type FolderItem,
} from "./folders";
import type { Song } from "./songs";

const song = (id: string) => ({ id, title: id }) as Song;
const folder = (id: string, name: string) => ({ id, name }) as Folder;
const item = (folder_id: string, song_id: string) => ({ folder_id, song_id }) as FolderItem;

describe("folders", () => {
  const items = [item("w", "a"), item("w", "c"), item("r", "c"), item("w", "gone")];

  it("lists a folder's songs in the library's order, leaving out unreadable ones", () => {
    expect(songsInFolder([song("a"), song("b"), song("c")], items, "w").map((s) => s.id)).toEqual([
      "a",
      "c",
    ]);
    expect(songsInFolder([song("a")], items, "none")).toEqual([]);
  });

  it("counts only songs that can still be read", () => {
    expect(Object.fromEntries(folderCounts([song("a"), song("c")], items))).toEqual({ w: 2, r: 1 });
  });

  it("sorts folders A–Z, ignoring capitals and accents", () => {
    expect(
      sortFolders([folder("1", "rock"), folder("2", "Ébano"), folder("3", "Adoração")]).map(
        (f) => f.name,
      ),
    ).toEqual(["Adoração", "Ébano", "rock"]);
  });

  it("works out which folders to add and take away", () => {
    expect(folderChanges(["a", "b"], ["b", "c"])).toEqual([
      { folderId: "c", inFolder: true },
      { folderId: "a", inFolder: false },
    ]);
    expect(folderChanges(["a"], ["a"])).toEqual([]);
    expect(folderChanges([], ["x"])).toEqual([{ folderId: "x", inFolder: true }]);
  });

  it("checks a folder name", () => {
    const folders = [folder("1", "Worship")];
    expect(folderNameProblem("  ", folders)).toMatch(/name/);
    expect(folderNameProblem("x".repeat(61), folders)).toMatch(/60/);
    expect(folderNameProblem(" worship ", folders)).toMatch(/already/);
    // Renaming a folder to its own name, or a new name, is fine.
    expect(folderNameProblem("WORSHIP", folders, "1")).toBeNull();
    expect(folderNameProblem("Rock", folders)).toBeNull();
  });
});
