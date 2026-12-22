// Nashville numbers: a band leader calls "go to the 4" and everyone plays the chord
// four steps up the key's scale. In D: 1 = D, 2 = Em, 3 = F#m, 4 = G, 5 = A, 6 = Bm,
// 7 = C#dim. In a minor key 1 is the minor chord: in Am, 1 = Am, 3 = C, 6 = F.

import { noteIndex, parseChord } from "./chords";

export interface NashvilleNumber {
  /** 1 to 7. */
  number: number;
  /** The chord on that step of the scale, e.g. "Em", "C#dim". */
  chord: string;
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
// Steps of the scale in semitones from the key, and the chord each step makes.
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_CHORDS = ["", "m", "m", "", "", "m", "dim"];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];
const MINOR_CHORDS = ["m", "dim", "", "m", "m", "", ""];

// Spellings guitarists never write: E# is F, Cb is B.
const RARE: Record<string, string> = { "E#": "F", "B#": "C", Fb: "E", Cb: "B" };

/**
 * Spells a pitch on a given letter, so a scale uses each letter once (F#, not Gb, in
 * D). Falls back to a plain spelling where that would need a double sharp or flat.
 */
function spell(letterIndex: number, pitch: number, preferFlats: boolean): string {
  const letter = LETTERS[letterIndex % 7]!;
  const diff = (((pitch - NATURAL[letterIndex % 7]!) % 12) + 12) % 12;
  const name = diff === 0 ? letter : diff === 1 ? `${letter}#` : diff === 11 ? `${letter}b` : null;
  if (name) return RARE[name] ?? name;
  const sharps = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const flats = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  return (preferFlats ? flats : sharps)[pitch]!;
}

/** The seven numbered chords of a key such as "D" or "F#m"; empty when it isn't a key. */
export function nashvilleNumbers(key: string): NashvilleNumber[] {
  const chord = parseChord(key);
  if (!chord) return [];
  const root = noteIndex(chord.root);
  if (root < 0) return [];
  const minor = /^(m(?!aj)|min|-)/.test(chord.quality);
  const steps = minor ? MINOR_STEPS : MAJOR_STEPS;
  const qualities = minor ? MINOR_CHORDS : MAJOR_CHORDS;
  const letter = LETTERS.indexOf(chord.root[0]!);
  const preferFlats = chord.root.endsWith("b") || (chord.root === "F" && !minor);
  return steps.map((step, i) => ({
    number: i + 1,
    chord: spell(letter + i, (root + step) % 12, preferFlats) + qualities[i],
  }));
}
