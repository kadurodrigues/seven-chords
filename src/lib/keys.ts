// The twelve keys a song can be moved to, spelled the way guitarists write them.

import { noteIndex, parseChord } from "./chords";

const MAJOR = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
// Minor keys read G#m rather than Abm, as chord sites write them.
const MINOR = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

export interface KeyOption {
  name: string;
  /** Semitones from the original key, between -5 and 6 (the nearer way round). */
  transpose: number;
}

/** Every key from the original upwards by half steps, the original first. */
export function keyOptions(originalKey: string): KeyOption[] {
  const chord = parseChord(originalKey);
  if (!chord) return [];
  const minor = /^(m(?!aj)|min|-)/.test(chord.quality);
  const names = minor ? MINOR : MAJOR;
  const root = noteIndex(chord.root);
  return Array.from({ length: 12 }, (_, step) => ({
    name: names[(root + step) % 12] + (minor ? "m" : ""),
    transpose: nearest(step),
  }));
}

/** The same shift written the shorter way: +7 is -5, +11 is -1. */
export function nearest(semitones: number): number {
  const wrapped = ((semitones % 12) + 12) % 12;
  return wrapped > 6 ? wrapped - 12 : wrapped;
}
