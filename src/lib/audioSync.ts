// Syncing a song's page to its recording. The owner marks lines while the audio
// plays: each mark says "at this second, this line starts". While the audio plays,
// the page scrolls so the line being played sits a little below the top of the
// screen, moving smoothly from one mark to the next. With no marks, the page moves
// through the whole sheet evenly over the length of the recording.
//
// Lines are counted in the song as written (parseChordPro of its content), so marks
// still fit after a key change or in lyric mode; editing the words moves them with
// their lines (see remapSyncPoints).

import { parseChordPro, type SongLine } from "./chordpro";

export interface SyncPoint {
  /** Seconds into the recording. */
  t: number;
  /** The line that starts there, as an index into the written song's lines. */
  line: number;
}

/** Any recording whose position can be read and moved: an audio file or a YouTube video. */
export interface TimedPlayer {
  readonly duration: number;
  readonly isPlaying: boolean;
  readonly currentTime: number;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
}

/** The song's recording, for the song screen to follow and to control from the toolbar. */
export interface AudioLink {
  status: "loading" | "ready" | "error";
  error?: string;
  player: TimedPlayer | null;
  playing: boolean;
  toggle: () => void;
  /** Jumps to `seconds` and starts playing (or queues it while still loading). */
  playFrom: (seconds: number) => void;
  /** Silent: the recording's volume at 0. The page still follows along. */
  muted: boolean;
  toggleMute: () => void;
}

/** The database's own limit on marks per song. */
export const MAX_SYNC_POINTS = 500;

/** Marks in time order, with times rounded to hundredths of a second. */
export function sortSyncPoints(points: SyncPoint[]): SyncPoint[] {
  return points
    .map((p) => ({ t: Math.round(p.t * 100) / 100, line: p.line }))
    .sort((a, b) => a.t - b.t || a.line - b.line);
}

/** The marks a song has, or none when the column is missing or holds something else. */
export function readSyncPoints(value: unknown): SyncPoint[] {
  if (!Array.isArray(value)) return [];
  return sortSyncPoints(
    value.filter(
      (p): p is SyncPoint =>
        typeof p === "object" &&
        p !== null &&
        Number.isFinite((p as SyncPoint).t) &&
        Number.isInteger((p as SyncPoint).line) &&
        (p as SyncPoint).t >= 0 &&
        (p as SyncPoint).line >= 0,
    ),
  );
}

/**
 * Where on the page the audio is, in page pixels, at `time` seconds.
 *
 * `lineTop` gives a line's top on the page; `start` and `end` are the top and
 * bottom of the sheet, which the audio is at when it begins and ends. Between two
 * marks the position moves evenly. When the next mark is back up the page (a
 * repeated chorus), it waits on the earlier line until the jump.
 */
export function syncedPosition(
  time: number,
  duration: number,
  points: SyncPoint[],
  lineTop: (line: number) => number,
  start: number,
  end: number,
): number {
  const stops = [
    { t: 0, y: start },
    ...points.filter((p) => p.t > 0 && p.t < duration).map((p) => ({ t: p.t, y: lineTop(p.line) })),
    { t: Math.max(duration, 0), y: end },
  ];
  // A mark at the very start still counts: the page starts on its line.
  const first = points.find((p) => p.t <= 0);
  if (first) stops[0] = { t: 0, y: lineTop(first.line) };

  if (time <= 0) return stops[0].y;
  for (let i = 1; i < stops.length; i++) {
    const to = stops[i];
    if (time > to.t) continue;
    const from = stops[i - 1];
    if (time === to.t) return to.y;
    if (to.y < from.y || to.t <= from.t) return from.y;
    return from.y + ((to.y - from.y) * (time - from.t)) / (to.t - from.t);
  }
  return stops.at(-1)!.y;
}

/**
 * The recording time (`t` in seconds) to start from when a marked `line` is tapped,
 * or null if that line has no mark. When the same written line was marked more than
 * once (a repeated chorus written once), tapping it again while playing near one of
 * its marks steps to the next occurrence, wrapping back to the first.
 */
export function timeForLine(
  line: number,
  points: SyncPoint[],
  currentTime = 0,
  playing = false,
): number | null {
  const matches = points.filter((p) => p.line === line);
  if (matches.length === 0) return null;
  if (matches.length === 1 || !playing) return matches[0].t;
  const nearCurrent = matches.findIndex((p) => Math.abs(currentTime - p.t) < 5);
  if (nearCurrent === -1) return matches[0].t;
  return matches[(nearCurrent + 1) % matches.length].t;
}

/**
 * Moves marks to follow their lines when a song's text is edited: a line that's
 * still there keeps its marks, wherever it now is; marks on a removed line go.
 * Lines are matched in order (longest common subsequence), so moving a verse
 * around keeps the marks of whichever lines stayed in place.
 */
export function remapSyncPoints(
  oldContent: string,
  newContent: string,
  points: SyncPoint[],
): SyncPoint[] {
  if (points.length === 0 || oldContent === newContent) return points;
  const before = parseChordPro(oldContent).lines.map(lineKey);
  const after = parseChordPro(newContent).lines.map(lineKey);
  const moved = matchLines(before, after);
  return points.flatMap((p) => {
    const line = moved.get(p.line);
    return line === undefined ? [] : [{ t: p.t, line }];
  });
}

function lineKey(line: SongLine): string {
  switch (line.type) {
    case "section":
      return `s:${line.label}`;
    case "tab":
      return `t:${line.lines.join("\n")}`;
    case "empty":
      return "e";
    default:
      return `${line.type[0]}:${line.segments.map((s) => `${s.chord ?? s.annotation ?? ""}|${s.text}`).join("")}`;
  }
}

/** Old line index to new, for the lines both versions share in the same order. */
function matchLines(before: string[], after: string[]): Map<number, number> {
  const n = before.length;
  const m = after.length;
  // lengths[i][j]: the longest common run of before[i..] and after[j..].
  const lengths = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lengths[i][j] =
        before[i] === after[j]
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);

  const moved = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) moved.set(i++, j++);
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return moved;
}
