import { describe, expect, it } from "vitest";

import { checkParts, draftsKey, emptyPart, medleySummary, partDrafts } from "./medley";

const A = "https://youtu.be/aaaaaaaaaaa";
const B = "https://youtu.be/bbbbbbbbbbb";
const draft = (url: string, start = "", end = "", name = "") => ({
  ...emptyPart(),
  url,
  start,
  end,
  name,
});

describe("partDrafts", () => {
  it("starts with one empty part, or the saved link", () => {
    expect(partDrafts().map((d) => d.url)).toEqual([""]);
    expect(partDrafts({ youtube_parts: [] }).map((d) => d.url)).toEqual([""]);
    expect(
      partDrafts({ youtube_parts: [{ url: A, start: null, end: null, name: "" }] }).map(
        (d) => d.url,
      ),
    ).toEqual([A]);
  });

  it("shows saved times as clock times", () => {
    const [first, second] = partDrafts({
      youtube_parts: [
        { url: A, start: null, end: 272, name: "One" },
        { url: B, start: 152, end: null, name: "" },
      ],
    });
    expect([first?.start, first?.end, first?.name]).toEqual(["", "4:32", "One"]);
    expect([second?.start, second?.end]).toEqual(["2:32", ""]);
  });

  it("tells changes apart from new ids", () => {
    expect(draftsKey([draft(A)])).toBe(draftsKey([draft(A)]));
    expect(draftsKey([draft(A)])).not.toBe(draftsKey([draft(B)]));
  });
});

describe("checkParts", () => {
  it("saves nothing for an empty field, and a plain link as one part", () => {
    expect(checkParts([emptyPart()])).toEqual({ rows: [], problems: {} });
    expect(checkParts([draft(` ${A} `)]).rows).toEqual([
      { url: A, start: null, end: null, name: "" },
    ]);
  });

  it("turns a medley's times into seconds", () => {
    const { rows, problems } = checkParts([
      draft(A, "", "4:32", " One "),
      emptyPart(),
      draft(B, "2:32", ""),
    ]);
    expect(problems).toEqual({});
    expect(rows).toEqual([
      { url: A, start: null, end: 272, name: "One" },
      { url: B, start: 152, end: null, name: "" },
    ]);
  });

  it("says what's wrong with each part", () => {
    const parts = [
      draft(A),
      draft("nope"),
      draft(B, "4:75"),
      draft(B, "3:00", "2:00"),
      draft("", "", "", "Named only"),
      draft(B),
    ];
    const { problems } = checkParts(parts);
    expect(Object.values(problems)).toEqual([
      "Add an end time: it's where the next video takes over.",
      "That isn't a link to a YouTube video. Copy it from the video's Share button.",
      "Write times as minutes:seconds, like 4:32.",
      "The end has to come after the start.",
      "Paste the video's YouTube link.",
    ]);
    expect(problems[parts[5]!.id]).toBeUndefined();
  });

  it("measures an end against the link's own start", () => {
    expect(checkParts([draft(`${A}?t=60`, "", "0:30")]).problems).not.toEqual({});
  });
});

describe("medleySummary", () => {
  it("adds up the parts when every one ends", () => {
    expect(
      medleySummary([
        { url: A, start: null, end: 272, name: "" },
        { url: B, start: 152, end: 300, name: "" },
      ]),
    ).toBe("2 videos, 7:00 in all");
    expect(
      medleySummary([
        { url: A, start: null, end: 272, name: "" },
        { url: B, start: 152, end: null, name: "" },
      ]),
    ).toBe("2 videos");
  });
});

describe("a medley part's tempo", () => {
  const A = "https://youtu.be/aaaaaaaaaaa";
  it("saves its own BPM, and checks it", () => {
    const part = { ...emptyPart(), url: A, bpm: "92" };
    expect(checkParts([part]).rows[0]?.bpm).toBe(92);
    expect(Object.values(checkParts([{ ...part, bpm: "fast" }]).problems)).toHaveLength(1);
  });

  it("keeps beat 1 while the link stays the same", () => {
    const [draft] = partDrafts({
      youtube_parts: [{ url: A, start: null, end: null, name: "", beat_one: 1.5 }],
    });
    expect(checkParts([draft!]).rows[0]?.beat_one).toBe(1.5);
    const moved = { ...draft!, url: "https://youtu.be/bbbbbbbbbbb" };
    expect(checkParts([moved]).rows[0]).not.toHaveProperty("beat_one");
  });
});
