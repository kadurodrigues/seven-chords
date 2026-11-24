import { describe, expect, test } from "vitest";

import { groupBandmates, personName, type Person } from "./bandmates";
import type { BandmateRow } from "./database.types";

const ME = "me";
const person = (id: string, first_name: string, last_name = ""): Person => ({
  id,
  first_name,
  last_name,
  avatar_url: "",
});
const row = (
  requester_id: string,
  addressee_id: string,
  status: BandmateRow["status"],
): BandmateRow => ({ requester_id, addressee_id, status, created_at: "", accepted_at: null });

describe("groupBandmates", () => {
  const people = new Map(
    [
      person("z", "Zé"),
      person("a", "Ana", "Silva"),
      person("in", "Inês"),
      person("out", "Rui"),
    ].map((p) => [p.id, p]),
  );

  test("sorts pairs into bandmates (by name) and requests each way", () => {
    const grouped = groupBandmates(
      [
        row(ME, "z", "accepted"),
        row("a", ME, "accepted"),
        row("in", ME, "pending"),
        row(ME, "out", "pending"),
      ],
      people,
      ME,
    );
    expect(grouped.bandmates.map((p) => p.id)).toEqual(["a", "z"]);
    expect(grouped.incoming.map((p) => p.id)).toEqual(["in"]);
    expect(grouped.outgoing.map((p) => p.id)).toEqual(["out"]);
    expect(Object.fromEntries(grouped.status)).toEqual({
      z: "bandmate",
      a: "bandmate",
      in: "incoming",
      out: "outgoing",
    });
  });

  test("someone whose profile hasn't loaded is still listed, without a name", () => {
    const grouped = groupBandmates([row(ME, "new", "accepted")], undefined, ME);
    expect(grouped.bandmates).toEqual([person("new", "")]);
    expect(personName(grouped.bandmates[0])).toBe("A bandmate");
  });

  test("nothing before the rows or the user are known", () => {
    expect(groupBandmates(undefined, people, ME).bandmates).toEqual([]);
    expect(groupBandmates([row(ME, "z", "accepted")], people, undefined).bandmates).toEqual([]);
  });
});
