// Finds the standard guitar shape for a chord symbol in chords-db.
// https://github.com/tombatossals/chords-db

import guitar from "@tombatossals/chords-db/lib/guitar.json";

import { noteIndex, parseChord } from "./chords";

export interface ChordShape {
  /** Per string, low E to high E: -1 muted, 0 open, otherwise fret relative to baseFret. */
  frets: number[];
  fingers: number[];
  baseFret: number;
  /** Frets (relative to baseFret) played as a barre. */
  barres: number[];
}

interface DbChord {
  key: string;
  suffix: string;
  positions: ChordShape[];
}

const chords = guitar.chords as unknown as Record<string, DbChord[]>;

// chords-db files each pitch under one name.
const DB_KEYS = ["C", "Csharp", "D", "Eb", "E", "F", "Fsharp", "G", "Ab", "A", "Bb", "B"];
const DB_BASS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

// Common ways of writing a quality, mapped to chords-db's suffix.
const SUFFIXES: Record<string, string> = {
  "": "major",
  M: "major",
  maj: "major",
  m: "minor",
  min: "minor",
  "-": "minor",
  "5": "major",
  "7M": "maj7",
  M7: "maj7",
  Δ: "maj7",
  Δ7: "maj7",
  "7M9": "maj9",
  "74": "7sus4",
  "47": "7sus4",
  M9: "maj9",
  m7M: "mmaj7",
  mM7: "mmaj7",
  mmaj7: "mmaj7",
  m79: "m9",
  m711: "m11",
  "79": "9",
  "711": "11",
  "713": "13",
  "7+5": "aug7",
  "7#5": "aug7",
  "+7": "aug7",
  aug7: "aug7",
  "+": "aug",
  "5+": "aug",
  "°": "dim",
  º: "dim",
  "°7": "dim7",
  º7: "dim7",
  ø: "m7b5",
  ø7: "m7b5",
  "m7-5": "m7b5",
  "7-9": "7b9",
  "7+9": "7#9",
  "9-": "7b9",
  "79-": "7b9",
  "79+": "7#9",
  sus: "sus4",
  "7sus": "7sus4",
  "4": "sus4",
  "2": "sus2",
  add2: "add9",
  "9add": "add9",
  "6/9": "69",
  "69": "69",
  m69: "m69",
  madd2: "madd9",
};

/** The first (most common) shape for a chord, or null if chords-db has nothing close. */
export function findShape(symbol: string): ChordShape | null {
  const chord = parseChord(symbol);
  if (!chord) return null;
  const variants = chords[DB_KEYS[noteIndex(chord.root)]];
  if (!variants) return null;

  const suffix = normaliseQuality(chord.quality);
  const candidates: string[] = [];
  if (chord.bass) {
    const bass = DB_BASS[noteIndex(chord.bass)];
    candidates.push(suffix === "major" ? `/${bass}` : `${suffix}/${bass}`);
  }
  candidates.push(suffix, ...fallbacks(suffix));

  for (const candidate of candidates) {
    const found = variants.find((v) => v.suffix === candidate);
    if (found) return found.positions[0];
  }
  return null;
}

function normaliseQuality(quality: string): string {
  // "Am7(9)", "C7(b9)", "Dm(add9)", "A7/9": parentheses, commas and a slash before a
  // number only group extensions.
  const flat = quality
    .replace(/[(),]|\/(?=[#b+-]?\d)/g, "")
    .replace(/^min/, "m")
    .replace(/^-(?=\d|$)/, "m");
  return SUFFIXES[flat] ?? flat;
}

/** Simpler chords to fall back to, so an exotic extension still gets a usable shape. */
function fallbacks(suffix: string): string[] {
  const minor = /^m(?!aj)/.test(suffix);
  const seventh = /7|9|11|13/.test(suffix) && !/maj|M/.test(suffix);
  const list: string[] = [];
  if (minor && seventh) list.push("m7");
  if (/maj/.test(suffix)) list.push("maj7");
  if (!minor && seventh) list.push("7");
  if (/dim/.test(suffix)) list.push("dim");
  if (/sus/.test(suffix)) list.push("sus4");
  list.push(minor ? "minor" : "major");
  return list;
}
