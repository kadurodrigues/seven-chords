// Experiment: lining up a transcription's timed words with a song's lyric lines,
// to place sync marks automatically. Pure functions, no I/O, so they can be tested.
//
// The transcription (WhisperX on the vocals part) gets many sung words slightly
// wrong, and a chorus written once is sung several times. So:
// 1. For every lyric line, find each stretch of the transcript that loosely spells
//    it (fuzzy word matches, in order): a candidate, with a score and a start time.
// 2. Pick the best set of candidates that don't overlap in time, preferring lines
//    that follow the previous pick in the written order (a song mostly reads top
//    to bottom; repeats jump back).
// 3. Each pick becomes a mark: { t: its first word's start, line }.

export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

export interface LyricLine {
  /** The line's index in the parsed song, which sync marks refer to. */
  line: number;
  text: string;
}

export interface Mark {
  t: number;
  line: number;
}

export interface Candidate {
  line: number;
  /** Index of the first and last matched transcript word. */
  from: number;
  to: number;
  start: number;
  /** Matched words over the line's word count, 0–1. */
  score: number;
}

/** Lower-case words without accents or punctuation: "Tão, sublime!" → ["tao", "sublime"]. */
export function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Similarity of two words, 0–1, from their edit distance. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const row = [i];
    for (let j = 1; j <= n; j++)
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = row;
  }
  return 1 - prev[n]! / Math.max(m, n);
}

const WORD_MATCH = 0.7;

/**
 * How well `line` (its words) is spelled by the transcript from word `from` on:
 * the longest in-order run of loosely matching words, allowing a few extra or
 * missing words. Returns the score (matched / line length) and the last word used.
 */
function matchAt(
  line: string[],
  transcript: string[],
  from: number,
): { score: number; to: number; first: number } {
  const window = transcript.slice(from, from + line.length + Math.ceil(line.length / 2) + 1);
  // LCS with fuzzy equality, remembering where the match starts and ends.
  const m = line.length;
  const n = window.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i]![j] =
        similarity(line[i - 1]!, window[j - 1]!) >= WORD_MATCH
          ? dp[i - 1]![j - 1]! + 1
          : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
  // Walk back to find the first and last matched transcript words.
  let i = m;
  let j = n;
  let first = -1;
  let last = -1;
  while (i > 0 && j > 0) {
    if (
      similarity(line[i - 1]!, window[j - 1]!) >= WORD_MATCH &&
      dp[i]![j] === dp[i - 1]![j - 1]! + 1
    ) {
      if (last < 0) last = j - 1;
      first = j - 1;
      i--;
      j--;
    } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) i--;
    else j--;
  }
  return { score: dp[m]![n]! / m, to: from + Math.max(last, 0), first: from + Math.max(first, 0) };
}

/** Every place each lyric line seems to be sung, best ones only (no near-duplicates). */
export function candidates(
  lines: LyricLine[],
  transcript: TimedWord[],
  minScore = 0.6,
): Candidate[] {
  const said = transcript.map((w) => words(w.word).join(""));
  const found: Candidate[] = [];
  for (const { line, text } of lines) {
    const lineWords = words(text);
    // Too short to place reliably ("Oh", "Yeah").
    if (lineWords.length < 2) continue;
    const here: Candidate[] = [];
    for (let k = 0; k < said.length; k++) {
      if (
        similarity(lineWords[0]!, said[k]!) < WORD_MATCH &&
        similarity(lineWords[1]!, said[k]!) < WORD_MATCH
      )
        continue;
      const { score, to, first } = matchAt(lineWords, said, k);
      if (score >= minScore)
        here.push({ line, from: first, to, start: transcript[first]!.start, score });
    }
    // Keep the best of overlapping matches for this line.
    here.sort((a, b) => b.score - a.score || a.from - b.from);
    const kept: Candidate[] = [];
    for (const c of here) if (!kept.some((k) => c.from <= k.to && k.from <= c.to)) kept.push(c);
    found.push(...kept);
  }
  return found.sort((a, b) => a.from - b.from || b.score - a.score);
}

/** Lines in the written order, to reward picks that follow on from the previous one. */
function followsOn(prev: number, next: number, order: number[]): boolean {
  const a = order.indexOf(prev);
  const b = order.indexOf(next);
  return a >= 0 && b === a + 1;
}

/**
 * The best set of candidates that don't overlap in the transcript: weighted by
 * score, with a bonus for following the previous pick's line in the written order.
 */
export function pick(found: Candidate[], lineOrder: number[], followBonus = 0.5): Candidate[] {
  const n = found.length;
  const best: number[] = Array(n).fill(0);
  const back: number[] = Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    best[c] = found[c]!.score;
    for (let p = 0; p < c; p++) {
      if (found[p]!.to >= found[c]!.from) continue;
      const bonus = followsOn(found[p]!.line, found[c]!.line, lineOrder) ? followBonus : 0;
      const total = best[p]! + found[c]!.score + bonus;
      if (total > best[c]!) {
        best[c] = total;
        back[c] = p;
      }
    }
  }
  let end = -1;
  for (let c = 0; c < n; c++) if (end < 0 || best[c]! > best[end]!) end = c;
  const chosen: Candidate[] = [];
  for (let c = end; c >= 0; c = back[c]!) chosen.push(found[c]!);
  return chosen.reverse();
}

/** Sync marks for a song: its lyric lines placed on the transcript's timed words. */
export function align(lines: LyricLine[], transcript: TimedWord[]): Mark[] {
  const chosen = pick(
    candidates(lines, transcript),
    lines.map((l) => l.line),
  );
  return chosen.map((c) => ({ t: Math.round(c.start * 100) / 100, line: c.line }));
}

export interface Score {
  /** Hand-placed marks on lyric lines (the answer key). */
  marks: number;
  /** …that got an automatic mark on the same line within 0.5 s / 1 s / 2 s. */
  within05: number;
  within1: number;
  within2: number;
  /** Median gap, in seconds, between a hand mark and the nearest automatic one on its line. */
  medianError: number | null;
  /** Automatic marks with no hand mark on that line within 2 s (likely wrong). */
  extra: number;
  /** Hand marks on lines with no lyrics (instrumental rows), which can't be found by ear. */
  instrumental: number;
}

/** How close automatic marks are to hand-placed ones. */
export function score(auto: Mark[], manual: Mark[], lyricLines: Set<number>): Score {
  const onLyrics = manual.filter((m) => lyricLines.has(m.line));
  const errors = onLyrics.map((m) => {
    const same = auto.filter((a) => a.line === m.line).map((a) => Math.abs(a.t - m.t));
    return same.length ? Math.min(...same) : Infinity;
  });
  const finite = errors.filter(Number.isFinite).sort((a, b) => a - b);
  const extra = auto.filter(
    (a) => !manual.some((m) => m.line === a.line && Math.abs(m.t - a.t) <= 2),
  ).length;
  return {
    marks: onLyrics.length,
    within05: errors.filter((e) => e <= 0.5).length,
    within1: errors.filter((e) => e <= 1).length,
    within2: errors.filter((e) => e <= 2).length,
    medianError: finite.length ? finite[Math.floor(finite.length / 2)]! : null,
    extra,
    instrumental: manual.length - onLyrics.length,
  };
}
