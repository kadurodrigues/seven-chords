// Converts songs pasted from chord websites (Ultimate Guitar, Cifra Club, ...)
// into ChordPro. Those sites write chords on their own line, spaced so each one
// sits above the syllable it's played on; this merges each chord line into the
// lyric line below it by column.

import { isChord } from "./chords";
import { looksLikeChordPro } from "./chordpro";

// Bar lines, repeat marks and the like that can share a line with chords.
// Also a one-word note in brackets, like "(PAUSA)" or "(break)", shown above the lyric.
const CHORD_LINE_NOISE =
  /^(\|+|-+|\/+|%|x\d+|\d+x|\(x?\d+x?\)|n\.?c\.?|\(n\.?c\.?\)|\.+|\(|\)|\(\p{L}{2,20}\))$/iu;
// "e|---3---|", but not a bar-line chord row like "G | D | Em |".
const TAB_LINE = /^\s*[a-gA-G][#b]?\s*\|(?=.*--)[-|\d\s\w/\\~()^.*]*$/;
const SECTION_LABEL = /^\s*\[([^\]]+)\]\s*(.*)$/;
const DIRECTIVE = /^\s*\{.*\}\s*$/;
const INLINE_CHORD = /\[([^\]\n]+)\]/g;
// Cifra Club pages long tabs as "Parte 1 de 4"; the pager text comes along with a copy.
const TAB_PAGER = /^\s*Parte \d+ de \d+\s*$/i;
// Section names on a line of their own, as Planning Center and many sites write them,
// in English and Portuguese, optionally numbered: "Verse 2", "Pré-Refrão", "Chorus:".
const PLAIN_SECTION =
  /^\s*((?:intro(?:dução)?|verse|verso|pre[- ]?chorus|pr[eé][- ]?refr[aã]o|chorus|refr[aã]o|refrain|coro|bridge|ponte|tag|interlude|interl[uú]dio|instrumental|solo|outro|ending|final|vamp|turnaround)(?:\s*\d+)?)\s*:?\s*$/i;
// "Aos.pés.da.cruz": a word, a period, a word, with no space.
const DOT_JOINED = /\p{L}\.\p{L}/u;

interface Token {
  text: string;
  column: number;
}

/**
 * Converts chords-above-lyrics text to ChordPro. Text that is already ChordPro is
 * returned as is, unless `force` is set: then the lines that still need converting
 * are converted and the lines already in ChordPro are kept.
 */
export function convertToChordPro(pasted: string, { force = false } = {}): string {
  const fromPlanningCenter = isDotSpaced(pasted);
  const text = pasted
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    // Web pages carry invisible characters that stop "G9" reading as a chord:
    // Cifra Club starts every line with a zero-width space.
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "")
    // Non-breaking and other typographic spaces.
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    // Ultimate Guitar's raw markup, in case it comes along with the paste.
    .replace(/\[\/?(ch|tab)\]/g, "")
    .split("\n")
    .map((line) => (fromPlanningCenter ? undot(line) : line))
    .join("\n");
  if (!force && looksLikeChordPro(text)) return text.trim();

  const input = text.split("\n").map((line) => line.trimEnd());
  const output: string[] = [];
  let inTab = false;

  for (let i = 0; i < input.length; i++) {
    let line = input[i];
    if (TAB_PAGER.test(line)) continue;

    const plainSection = PLAIN_SECTION.exec(line);
    if (plainSection) {
      output.push(`{comment: ${plainSection[1].trim()}}`);
      continue;
    }

    // Already ChordPro: directives, tab blocks and lines with inline chords.
    if (DIRECTIVE.test(line)) {
      if (/\{\s*(start_of_tab|sot)\b/.test(line)) inTab = true;
      if (/\{\s*(end_of_tab|eot)\b/.test(line)) inTab = false;
      output.push(line);
      continue;
    }
    if (inTab || hasInlineChords(line)) {
      output.push(line);
      continue;
    }

    if (TAB_LINE.test(line)) {
      const block: string[] = [];
      while (i < input.length && TAB_LINE.test(input[i])) block.push(input[i++]);
      i--;
      output.push("{start_of_tab}", ...block, "{end_of_tab}");
      continue;
    }

    // "[Chorus]" on its own, or "[Intro] G D Em" with chords after the label.
    const section = SECTION_LABEL.exec(line);
    if (section && !isChord(section[1])) {
      output.push(`{comment: ${section[1].trim()}}`);
      if (!section[2].trim()) continue;
      line = " ".repeat(line.length - section[2].length) + section[2];
    }

    const chords = chordLineTokens(line);
    if (!chords) {
      output.push(escapeBrackets(line));
      continue;
    }

    const next = input[i + 1];
    // Planning Center keeps no chord positions, so a row of several chords stays a
    // row rather than being spread over the lyric by meaningless columns.
    const positionless = fromPlanningCenter && chords.filter((t) => isChord(t.text)).length > 1;
    if (!positionless && next !== undefined && next.trim() !== "" && isLyricLine(next)) {
      output.push(mergeChordsIntoLyric(chords, next));
      i++;
    } else {
      output.push(chordsOnly(chords));
    }
  }

  return output
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Planning Center copies its charts with every space turned into a period:
 * "Aos.pés.da.cruz", "Verse.1", "A. G. D". True when most lines of words look like
 * that, so ordinary pastes with real sentence periods are left alone.
 */
function isDotSpaced(text: string): boolean {
  const wordy = text.split(/\r?\n/).filter((line) => /\p{L}{2,}.*\p{L}{2,}/u.test(line));
  const dotted = wordy.filter((line) => DOT_JOINED.test(line) && !/\p{L} \p{L}/u.test(line));
  return dotted.length >= 3 && dotted.length >= wordy.length * 0.4;
}

/**
 * Text from Planning Center with its periods turned back into spaces, for callers
 * that have recovered the chord columns themselves (the PDF import), so the chords
 * are then placed by column like any other paste.
 */
export function undotPlanningCenter(text: string): string {
  return isDotSpaced(text) ? text.split("\n").map(undot).join("\n") : text;
}

/**
 * Any period with something after it was a space. One ending the line stays, as a
 * lyric's full stop, unless it was a space too: after a space ("G ."), or on a line
 * of chords ("Am."), where the padding after the last chord ends in a period.
 */
function undot(line: string): string {
  if (DIRECTIVE.test(line)) return line;
  const spaced = line.replace(/\.(?=.)/g, " ");
  if (!spaced.endsWith(".")) return spaced;
  const trimmed = spaced.slice(0, -1).trimEnd();
  return /\s\.$/.test(spaced) || chordLineTokens(trimmed) ? trimmed : spaced;
}

function hasInlineChords(line: string): boolean {
  return [...line.matchAll(INLINE_CHORD)].some((m) => m[1].startsWith("*") || isChord(m[1]));
}

/** The line's tokens if it is made of chords (plus bar lines etc.), otherwise null. */
function chordLineTokens(line: string): Token[] | null {
  const tokens = [...line.matchAll(/\S+/g)].map((m) => ({ text: m[0], column: m.index! }));
  if (tokens.length === 0) return null;
  let chordCount = 0;
  for (const { text } of tokens) {
    if (isChord(text)) chordCount++;
    else if (!CHORD_LINE_NOISE.test(text)) return null;
  }
  return chordCount > 0 ? tokens : null;
}

function isLyricLine(line: string): boolean {
  return (
    !chordLineTokens(line) &&
    !TAB_LINE.test(line) &&
    !SECTION_LABEL.test(line) &&
    !PLAIN_SECTION.test(line) &&
    !DIRECTIVE.test(line)
  );
}

function mergeChordsIntoLyric(tokens: Token[], lyric: string): string {
  const longest = Math.max(...tokens.map((t) => t.column + 1));
  let result = escapeBrackets(lyric.padEnd(longest));
  // Escaping swaps characters one for one, and inserting right to left keeps every
  // earlier column valid.
  for (const token of [...tokens].reverse()) {
    const mark = isChord(token.text) ? `[${token.text}]` : `[*${token.text}]`;
    const column = snapToWord(result, token.column);
    result = result.slice(0, column) + mark + result.slice(column);
  }
  return result.trimEnd();
}

/** A chord typed one column early, on the space before a word, belongs to that word. */
function snapToWord(lyric: string, column: number): number {
  return lyric[column] === " " && /\S/.test(lyric[column + 1] ?? "") ? column + 1 : column;
}

function chordsOnly(tokens: Token[]): string {
  return tokens.map((t) => (isChord(t.text) ? `[${t.text}]` : `[*${t.text}]`)).join(" ");
}

/** Square brackets in lyrics would read as chords, so they become parentheses. */
function escapeBrackets(line: string): string {
  return line.replace(/\[/g, "(").replace(/\]/g, ")");
}
