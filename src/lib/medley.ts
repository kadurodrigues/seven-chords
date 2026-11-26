// The song editor's YouTube parts while they're being typed: links and times as
// text, checked and turned into what's saved (see readYouTubeParts for playing).

import { MAX_BPM, MIN_BPM } from "./click";
import type { YouTubePartRow } from "./database.types";
import { formatClock, parseClock, parseYouTube } from "./youtube";

export const MAX_PARTS = 10;

export interface PartDraft {
  /** Only for React to tell the parts apart while they're moved. */
  id: string;
  url: string;
  start: string;
  end: string;
  name: string;
  /** Its own tempo, in a medley; empty: the song's. */
  bpm: string;
  /** Where a bar starts, set on the song screen; kept while the link stays the same. */
  beatOne: { url: string; at: number } | null;
}

let lastId = 0;
export function emptyPart(): PartDraft {
  return { id: `part-${++lastId}`, url: "", start: "", end: "", name: "", bpm: "", beatOne: null };
}

/** What the editor starts with: the saved parts, else one empty. */
export function partDrafts(song?: { youtube_parts?: YouTubePartRow[] | null }): PartDraft[] {
  const rows: YouTubePartRow[] = song?.youtube_parts ?? [];
  const drafts = rows.map((row) => ({
    ...emptyPart(),
    url: row.url ?? "",
    start: typeof row.start === "number" ? formatClock(row.start) : "",
    end: typeof row.end === "number" ? formatClock(row.end) : "",
    name: row.name ?? "",
    bpm: typeof row.bpm === "number" ? String(row.bpm) : "",
    beatOne: typeof row.beat_one === "number" ? { url: row.url, at: row.beat_one } : null,
  }));
  return drafts.length > 0 ? drafts : [emptyPart()];
}

/** The parts as they'd be saved, ignoring the React ids: for telling if anything changed. */
export function draftsKey(drafts: PartDraft[]): string {
  return JSON.stringify(
    drafts.map(({ url, start, end, name, bpm }) => [url, start, end, name, bpm]),
  );
}

export interface CheckedParts {
  /** What to save, in order; empty when there's no video. */
  rows: YouTubePartRow[];
  /** What's wrong with a part, by its id. */
  problems: Record<string, string>;
}

/**
 * Checks the typed parts and turns them into what's saved. A part left completely
 * empty is skipped; every part but the last needs an end, where the next takes over.
 */
export function checkParts(drafts: PartDraft[]): CheckedParts {
  const filled = drafts.filter(
    (d) => d.url.trim() || d.start.trim() || d.end.trim() || d.name.trim() || d.bpm.trim(),
  );
  const rows: YouTubePartRow[] = [];
  const problems: Record<string, string> = {};
  filled.forEach((draft, i) => {
    const url = draft.url.trim();
    const video = parseYouTube(url);
    const start = draft.start.trim() ? parseClock(draft.start) : null;
    const end = draft.end.trim() ? parseClock(draft.end) : null;
    const bpm = draft.bpm.trim() ? Number(draft.bpm.trim().replace(",", ".")) : null;
    const last = i === filled.length - 1;
    let problem = "";
    if (!url) problem = "Paste the video's YouTube link.";
    else if (!video)
      problem = "That isn't a link to a YouTube video. Copy it from the video's Share button.";
    else if ((draft.start.trim() && start === null) || (draft.end.trim() && end === null))
      problem = "Write times as minutes:seconds, like 4:32.";
    else if (end !== null && end <= (start ?? video.start))
      problem = "The end has to come after the start.";
    else if (!last && end === null)
      problem = "Add an end time: it's where the next video takes over.";
    else if (bpm !== null && !(bpm >= MIN_BPM && bpm <= MAX_BPM))
      problem = `Write the tempo in beats per minute, from ${MIN_BPM} to ${MAX_BPM}.`;
    if (problem) problems[draft.id] = problem;
    const row: YouTubePartRow = { url, start, end, name: draft.name.trim() };
    if (bpm !== null) row.bpm = Math.round(bpm * 10) / 10;
    // Beat 1 was found in this video: it goes if the link changes.
    if (draft.beatOne && draft.beatOne.url === url) row.beat_one = draft.beatOne.at;
    rows.push(row);
  });
  return { rows, problems };
}

/** "3 videos, 11:48 in all", when every part's length is known. */
export function medleySummary(rows: YouTubePartRow[]): string {
  const videos = `${rows.length} videos`;
  let total = 0;
  for (const row of rows) {
    const start = row.start ?? parseYouTube(row.url)?.start ?? 0;
    if (row.end === null) return videos;
    total += row.end - start;
  }
  return `${videos}, ${formatClock(total)} in all`;
}
