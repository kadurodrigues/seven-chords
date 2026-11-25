// Capo and shapes: with the capo on a fret, the song keeps sounding in its key and
// is fingered with the shapes a few half steps lower. "Wonderwall" sounds in F#m;
// capo 2 plays it with Em shapes, capo 4 with Dm shapes, capo 9 with Am shapes.

import { noteIndex, parseChord } from "./chords";
import { ordinalFret } from "./frets";

/** How a shape's key is spelled: the names guitarists use for open chords. */
const SHAPE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
/** Keys with open-chord shapes, the ones worth a capo. */
const EASY_MAJOR = new Set(["C", "A", "G", "E", "D"]);
const EASY_MINOR = new Set(["A", "E", "D"]);

/** How far the capo goes, as in the capo picker. */
export const MAX_CAPO = 11;

export interface CapoOption {
  capo: number;
  /** The key of the shapes played, e.g. "Em". */
  shape: string;
  /** Open-chord shapes: C, A, G, E, D, or Am, Em, Dm. */
  easy: boolean;
}

function readKey(key: string): { index: number; minor: boolean } | null {
  const chord = parseChord(key);
  if (!chord) return null;
  const index = noteIndex(chord.root);
  if (index < 0) return null;
  const minor = /^(m(?!aj)|min|-)/.test(chord.quality);
  return { index, minor };
}

/** The key of the shapes played for a song sounding in `key` with the capo on `capo`. */
export function capoShape(key: string, capo: number): string | null {
  const read = readKey(key);
  if (!read) return null;
  const root = SHAPE_NAMES[(((read.index - capo) % 12) + 12) % 12]!;
  return read.minor ? `${root}m` : root;
}

function isEasy(shape: string): boolean {
  return shape.endsWith("m") ? EASY_MINOR.has(shape.slice(0, -1)) : EASY_MAJOR.has(shape);
}

/** Every way to play a song in `key`, from no capo up; empty when the key isn't known. */
export function capoOptions(key: string): CapoOption[] {
  if (!readKey(key)) return [];
  return Array.from({ length: MAX_CAPO + 1 }, (_, capo) => {
    const shape = capoShape(key, capo)!;
    return { capo, shape, easy: isEasy(shape) };
  });
}

/** The one to suggest: open-chord shapes on the lowest fret. */
export function suggestedCapo(options: CapoOption[]): CapoOption | undefined {
  return options.find((o) => o.easy);
}

/** "No capo", "Capo 2 · Em shape", or without a key "Capo 2nd fret". */
export function capoLabel(key: string, capo: number): string {
  if (capo === 0) return "No capo";
  const shape = key ? capoShape(key, capo) : null;
  return shape ? `Capo ${capo} · ${shape} shape` : `Capo ${ordinalFret(capo)} fret`;
}
