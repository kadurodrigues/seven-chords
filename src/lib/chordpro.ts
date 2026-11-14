// ChordPro is how songs are stored: chords sit inline in square brackets right
// before the syllable they're played on, e.g. "[G]Take me down to the [D]paradise".
// https://www.chordpro.org/chordpro/

import { isChord, parseChord, transposeChord } from "./chords";

export interface Segment {
  /** The chord played at the start of this segment, if any. */
  chord?: string;
  /** An annotation shown in the chord row but never transposed, e.g. "(2x)". */
  annotation?: string;
  text: string;
}

export type SongLine =
  | { type: "section"; label: string }
  | { type: "lyrics"; segments: Segment[] }
  | { type: "chords"; segments: Segment[] }
  | { type: "tab"; lines: string[] }
  | { type: "empty" };

export interface ParsedSong {
  meta: Record<string, string>;
  lines: SongLine[];
  /**
   * For a song with lines left out (lyricsOnly): each line's index in the song it
   * came from. Without it, lines are the song's own.
   */
  sources?: number[];
}

const DIRECTIVE_RE = /^\{\s*([\w-]+)\s*(?::\s*(.*?))?\s*\}$/;

const META_ALIASES: Record<string, string> = { t: "title", st: "subtitle", a: "artist" };
const SECTION_DIRECTIVES = new Set(["comment", "c", "comment_italic", "ci", "highlight"]);
const SECTION_STARTS: Record<string, string> = {
  start_of_chorus: "Chorus",
  soc: "Chorus",
  start_of_verse: "Verse",
  sov: "Verse",
  start_of_bridge: "Bridge",
  sob: "Bridge",
};
const TAB_START = new Set(["start_of_tab", "sot"]);
const TAB_END = new Set(["end_of_tab", "eot"]);

export function parseChordPro(source: string): ParsedSong {
  const meta: Record<string, string> = {};
  const lines: SongLine[] = [];
  let tab: string[] | null = null;

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const directive = DIRECTIVE_RE.exec(line.trim());

    if (tab) {
      if (directive && TAB_END.has(directive[1].toLowerCase())) {
        lines.push({ type: "tab", lines: tab });
        tab = null;
      } else {
        tab.push(line);
      }
      continue;
    }

    if (directive) {
      const name = directive[1].toLowerCase();
      const value = directive[2] ?? "";
      if (TAB_START.has(name)) tab = [];
      else if (SECTION_DIRECTIVES.has(name)) lines.push({ type: "section", label: value });
      else if (name in SECTION_STARTS)
        lines.push({ type: "section", label: value || SECTION_STARTS[name] });
      else if (value && !name.startsWith("end_of") && !name.startsWith("eo"))
        meta[META_ALIASES[name] ?? name] = value;
      continue;
    }

    if (line.trim() === "") {
      // Collapse runs of blank lines into one gap.
      if (lines.length > 0 && lines[lines.length - 1].type !== "empty")
        lines.push({ type: "empty" });
      continue;
    }

    const labelled = labelledChordRow(line);
    if (labelled) {
      lines.push(...labelled);
      continue;
    }

    const segments = parseSegments(line);
    const hasLyrics = segments.some((s) => s.text.trim() !== "");
    const hasChords = segments.some((s) => s.chord || s.annotation);
    lines.push({ type: hasChords && !hasLyrics ? "chords" : "lyrics", segments });
  }

  if (tab) lines.push({ type: "tab", lines: tab });
  while (lines.length > 0 && lines[lines.length - 1].type === "empty") lines.pop();
  return { meta, lines };
}

// Section names a row of chords may follow on the same line, in English and Portuguese.
const SECTION_WORD =
  /^(intro(?:dução)?|inter|interlude|interl[uú]dio|instrumental|solo|outro|ending|final|tag|vamp|turnaround|riff|break)$/i;
// Not chords, but at home in a row of them: "3X", "x2", "(2x)", bar lines, "(PAUSA)".
const ROW_NOTE = /^(\d+x|x\d+|\(x?\d+x?\)|\|+|-+|%|\/+|\(\p{L}{2,20}\))$/iu;

/**
 * "INTRO : Dm Am G4 G" or "Ending Dm Am 3X", as charts write an instrumental part:
 * a section name, then chords on the same line. Read as the section and a row of
 * chords, so the chords show (and transpose) as chords. The name is a section word
 * or a word in capitals; null for any other line, and for lines with inline chords.
 */
function labelledChordRow(line: string): SongLine[] | null {
  if (line.includes("[")) return null;
  const match = /^\s*(\p{L}{2,15})(\s+\d+)?\s*:?\s+(.+)$/u.exec(line);
  if (!match) return null;
  const [, word, number = "", rest] = match;
  if (!SECTION_WORD.test(word) && word !== word.toUpperCase()) return null;
  const tokens = rest
    .split(/\s+/) // Lone dots too: spacing left by songs imported from a PDF before it was undone.
    .filter((t) => t && t !== ":" && !/^\.+$/.test(t));
  if (!tokens.some((t) => isChord(t)) || !tokens.every((t) => isChord(t) || ROW_NOTE.test(t)))
    return null;
  return [
    { type: "section", label: word + number },
    {
      type: "chords",
      segments: tokens.map((t) =>
        isChord(t) ? { chord: t, text: " " } : { annotation: t, text: " " },
      ),
    },
  ];
}

function parseSegments(line: string): Segment[] {
  const segments: Segment[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  let pending: Omit<Segment, "text"> = {};
  let match: RegExpExecArray | null;

  while ((match = re.exec(line))) {
    const before = line.slice(last, match.index);
    if (before || pending.chord || pending.annotation) segments.push({ ...pending, text: before });
    const inner = match[1].trim();
    pending = inner.startsWith("*") ? { annotation: inner.slice(1) } : { chord: inner };
    last = re.lastIndex;
  }
  const rest = line.slice(last);
  if (rest || pending.chord || pending.annotation) segments.push({ ...pending, text: rest });
  return segments;
}

/** Every distinct chord in the song, in order of first appearance. */
export function songChords(song: ParsedSong): string[] {
  const seen = new Set<string>();
  for (const line of song.lines) {
    if (line.type !== "lyrics" && line.type !== "chords") continue;
    for (const { chord } of line.segments) if (chord && isChord(chord)) seen.add(chord);
  }
  return [...seen];
}

/**
 * A guess at the key: songs usually start on their home chord, so it's the first
 * chord's root, minor if that chord is minor.
 */
export function guessKey(song: ParsedSong): string {
  const first = songChords(song)[0];
  const chord = first ? parseChord(first) : null;
  if (!chord) return "";
  const minor = /^(m(?!aj)|min|-)/.test(chord.quality);
  return chord.root + (minor ? "m" : "");
}

export function transposeSong(song: ParsedSong, semitones: number): ParsedSong {
  if (semitones % 12 === 0) return song;
  return {
    meta: song.meta.key
      ? { ...song.meta, key: transposeChord(song.meta.key, semitones) }
      : song.meta,
    lines: song.lines.map((line) =>
      line.type === "lyrics" || line.type === "chords"
        ? {
            ...line,
            segments: line.segments.map((s) =>
              s.chord ? { ...s, chord: transposeChord(s.chord, semitones) } : s,
            ),
          }
        : line,
    ),
  };
}

/**
 * The song with only its words: chords, chord-only lines and tabs go, section
 * names stay, and the blank lines left behind collapse into one.
 */
export function lyricsOnly(song: ParsedSong): ParsedSong {
  const lines: SongLine[] = [];
  const sources: number[] = [];
  song.lines.forEach((line, index) => {
    if (line.type === "chords" || line.type === "tab") return;
    if (line.type === "lyrics") {
      const text = line.segments.map((s) => s.text).join("");
      if (text.trim()) {
        lines.push({ type: "lyrics", segments: [{ text }] });
        sources.push(song.sources?.[index] ?? index);
      }
      return;
    }
    if (line.type === "empty" && (lines.length === 0 || lines.at(-1)!.type === "empty")) return;
    lines.push(line);
    sources.push(song.sources?.[index] ?? index);
  });
  while (lines.at(-1)?.type === "empty") {
    lines.pop();
    sources.pop();
  }
  return { meta: song.meta, lines, sources };
}

/** True when the text already has inline [Chord] markup, so it shouldn't be converted. */
export function looksLikeChordPro(text: string): boolean {
  let inline = 0;
  for (const match of text.matchAll(/\[([^\]\n]+)\]/g)) if (isChord(match[1])) inline++;
  return inline >= 2 || /^\{\s*(title|t|soc|start_of_\w+|c|comment)\b/m.test(text);
}
