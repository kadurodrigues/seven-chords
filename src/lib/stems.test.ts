import { describe, expect, it } from "vitest";

import { audioStemPaths, hasAudioStems, readAudioStems, stemIdFromFileName } from "./stems";

describe("readAudioStems", () => {
  it("keeps the six htdemucs_6s path keys and drops unknown ones", () => {
    expect(
      readAudioStems({
        vocals: "a/vocals.mp3",
        drums: "a/drums.mp3",
        bass: "a/bass.mp3",
        guitar: "a/guitar.mp3",
        piano: "a/piano.mp3",
        other: "a/other.mp3",
        synth: "a/synth.mp3",
      }),
    ).toEqual({
      vocals: "a/vocals.mp3",
      drums: "a/drums.mp3",
      bass: "a/bass.mp3",
      guitar: "a/guitar.mp3",
      piano: "a/piano.mp3",
      other: "a/other.mp3",
    });
  });

  it("drops empty, overlong and non-string values", () => {
    expect(
      readAudioStems({
        vocals: "",
        drums: "x".repeat(301),
        bass: 12,
        guitar: "ok.mp3",
      }),
    ).toEqual({ guitar: "ok.mp3" });
  });

  it("treats missing or non-objects as no stems", () => {
    expect(readAudioStems(undefined)).toEqual({});
    expect(readAudioStems(null)).toEqual({});
    expect(readAudioStems([])).toEqual({});
  });
});

describe("audioStemPaths", () => {
  it("lists only attached stems", () => {
    expect(audioStemPaths({ vocals: "v.mp3", guitar: "g.mp3" })).toEqual(["v.mp3", "g.mp3"]);
    expect(hasAudioStems({})).toBe(false);
    expect(hasAudioStems({ bass: "b.mp3" })).toBe(true);
  });
});

describe("stemIdFromFileName", () => {
  it("matches Demucs basenames", () => {
    expect(stemIdFromFileName("vocals.mp3")).toBe("vocals");
    expect(stemIdFromFileName("guitar.mp3")).toBe("guitar");
    expect(stemIdFromFileName("01-song_drums.mp3")).toBe("drums");
    expect(stemIdFromFileName("bass.wav")).toBe("bass");
  });

  it("matches piano and other", () => {
    expect(stemIdFromFileName("piano.mp3")).toBe("piano");
    expect(stemIdFromFileName("other.mp3")).toBe("other");
    expect(stemIdFromFileName("song_other.mp3")).toBe("other");
  });

  it("doesn't mistake words that contain a stem name", () => {
    expect(stemIdFromFileName("brother.mp3")).toBeNull();
    expect(stemIdFromFileName("another-take.mp3")).toBeNull();
  });
});
