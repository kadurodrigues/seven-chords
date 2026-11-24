import { describe, expect, test } from "vitest";

import { gigsOnSameDay, namesList } from "./invitations";
import type { Setlist } from "./setlists";

const setlist = (id: string, gig_date: string, archived = false) =>
  ({ id, name: id, gig_date, archived_at: archived ? "2026-01-01" : null }) as Setlist;

describe("gigsOnSameDay", () => {
  test("other gigs you're on that day, not the invitation's own or archived ones", () => {
    const setlists = [
      setlist("invited", "2026-12-05"),
      setlist("mine", "2026-12-05"),
      setlist("archived", "2026-12-05", true),
      setlist("next day", "2026-12-06"),
    ];
    expect(
      gigsOnSameDay({ setlist_id: "invited", gig_date: "2026-12-05" }, setlists).map((s) => s.id),
    ).toEqual(["mine"]);
  });

  test("nothing before the setlists load", () => {
    expect(gigsOnSameDay({ setlist_id: "x", gig_date: "2026-12-05" }, undefined)).toEqual([]);
  });
});

describe("namesList", () => {
  test("reads naturally for any number of people", () => {
    expect(namesList([])).toBe("");
    expect(namesList(["Ana"])).toBe("Ana");
    expect(namesList(["Ana", "Rui"])).toBe("Ana and Rui");
    expect(namesList(["Ana", "Rui", "Inês"])).toBe("Ana, Rui and Inês");
    expect(namesList(["Ana", "Rui", "Inês", "Zé", "Bia"])).toBe("Ana, Rui and 3 others");
  });
});
