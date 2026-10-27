// Chord symbols: recognising them in pasted text, splitting them into parts and
// transposing them.

export interface Chord {
  root: string;
  /** Everything between the root and the bass note, e.g. "m7", "7M(9)", "sus4". */
  quality: string;
  bass?: string;
}

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
// The spelling guitarists use most for each pitch when the original was natural.
const COMMON = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

const NOTE = "[A-G](?:#|b)?";
// Qualities are built from these pieces only, so lyric words that start with a
// note letter ("And", "Be", "Day") are not mistaken for chords. A slash followed by
// a number is Brazilian notation for an extension ("A7/9", "D4/7"), not a bass note.
const QUALITY_PIECE =
  "maj|min|dim|aug|sus|add|alt|no|omit|M|m|°|º|ø|Δ|\\+|-|#|b|\\d|\\(|\\)|,|/(?=[#b+-]?\\d)";
const CHORD_RE = new RegExp(`^(${NOTE})((?:${QUALITY_PIECE})*)(?:/(${NOTE}))?$`);

export function parseChord(symbol: string): Chord | null {
  const match = CHORD_RE.exec(symbol.trim());
  if (!match) return null;
  const [, root, quality, bass] = match;
  if (!hasBalancedParens(quality)) return null;
  return { root, quality, bass };
}

export function isChord(symbol: string): boolean {
  return parseChord(symbol) !== null;
}

export function formatChord({ root, quality, bass }: Chord): string {
  return bass ? `${root}${quality}/${bass}` : `${root}${quality}`;
}

export function noteIndex(note: string): number {
  const sharp = SHARPS.indexOf(note);
  return sharp >= 0 ? sharp : FLATS.indexOf(note);
}

export function transposeNote(note: string, semitones: number): string {
  const index = noteIndex(note);
  if (index < 0) return note;
  const target = (((index + semitones) % 12) + 12) % 12;
  // Keep the original's accidental style, so a song written in flats stays in flats.
  if (note.endsWith("#")) return SHARPS[target];
  if (note.endsWith("b")) return FLATS[target];
  return COMMON[target];
}

/**
 * The bass note follows the root's spelling, so a chord never mixes sharps and
 * flats: F#9/A#, not F#9/Bb.
 */
function transposeBass(bass: string, root: string, semitones: number): string {
  const index = noteIndex(bass);
  if (index < 0) return bass;
  const target = (((index + semitones) % 12) + 12) % 12;
  if (root.endsWith("#")) return SHARPS[target];
  if (root.endsWith("b")) return FLATS[target];
  return transposeNote(bass, semitones);
}

/** Transposes a chord symbol; anything that isn't a chord is returned unchanged. */
export function transposeChord(symbol: string, semitones: number): string {
  const chord = parseChord(symbol);
  if (!chord || semitones % 12 === 0) return symbol;
  const root = transposeNote(chord.root, semitones);
  return formatChord({
    root,
    quality: chord.quality,
    bass: chord.bass && transposeBass(chord.bass, root, semitones),
  });
}

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")" && --depth < 0) return false;
  }
  return depth === 0;
}
