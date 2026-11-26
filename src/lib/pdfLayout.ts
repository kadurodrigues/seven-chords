// Rebuilds a chord chart's text from a PDF's positioned text. PDF text keeps each
// piece's position but not the spaces between pieces, so copying from a PDF puts
// every chord at the start of its line. Charts set in a fixed-width font (as
// Planning Center's are) can be rebuilt exactly: a piece's x position divided by the
// character width is its column.

import { isChord } from "./chords";
import { TIME_SIGNATURES, type TimeSignature } from "./click";
import { convertToChordPro, undotPlanningCenter } from "./importer";
import { songFromProportionalPdf } from "./pdfProportional";

export interface PdfText {
  str: string;
  x: number;
  y: number;
  width: number;
  /** Set in a fixed-width font: the chart body rather than its header. */
  monospace: boolean;
  /** Font size, in points. */
  size?: number;
}

/** A small filled shape, such as a sharp drawn rather than written. */
export interface PdfShape {
  x: number;
  /** Its bottom edge. */
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  items: PdfText[];
  width: number;
  shapes?: PdfShape[];
}

export interface ImportedSong {
  title?: string;
  artist?: string;
  key?: string;
  /** Beats per minute, from the chart's header. */
  bpm?: number;
  timeSignature?: TimeSignature;
  content: string;
}

/** Pieces whose baselines are this close (in points) sit on the same line. */
const SAME_LINE = 2;
/** Anything this near the bottom of the page is a footer, such as the page number. */
const FOOTER = 30;

export function songFromPdf(pages: PdfPage[]): ImportedSong {
  const body = pages.flatMap((page) =>
    page.items.filter((item) => item.monospace && item.str.trim() && item.y > FOOTER),
  );
  // Not a fixed-width chart: one set in an ordinary font, chords placed over the lyrics.
  if (body.length === 0) return songFromProportionalPdf(pages);

  const charWidth = median(body.filter((i) => i.str.length > 0).map((i) => i.width / i.str.length));
  const left = Math.min(...body.map((i) => i.x));

  const lines: string[] = [];
  for (const page of pages) {
    const items = page.items.filter((item) => item.monospace && item.str.trim() && item.y > FOOTER);
    for (const row of groupByLine(items)) {
      let line = "";
      for (const item of row.sort((a, b) => a.x - b.x)) {
        const column = Math.round((item.x - left) / charWidth);
        line = line.padEnd(column) + item.str;
      }
      // A row of nothing but periods is an empty lyric line whose spaces Planning
      // Center turned into periods, as under an instrumental's chords.
      if (/^[.\s]*$/.test(line)) continue;
      lines.push(line.trimEnd());
    }
  }

  const song = headerDetails(pages[0]);
  const order = song.order ? `{comment: Order: ${song.order}}\n\n` : "";
  return {
    title: song.title,
    artist: song.artist,
    key: song.key,
    ...song.tempo,
    content: order + convertToChordPro(undotPlanningCenter(lines.join("\n"))),
  };
}

/** Rows of items sharing a baseline, top of the page first. */
function groupByLine(items: PdfText[]): PdfText[][] {
  const rows: { y: number; items: PdfText[] }[] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    const row = rows.find((r) => Math.abs(r.y - item.y) <= SAME_LINE);
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.map((r) => r.items);
}

/**
 * Planning Center heads page one with "Title [Key, 85 bpm, 4/4]", then
 * "[Artist] by Writer", then the arrangement order ("Intro, V1, C, ...").
 */
function headerDetails(page: PdfPage | undefined) {
  const header = groupByLine(page?.items.filter((i) => !i.monospace && i.str.trim()) ?? [])
    .map((row) =>
      row
        .map((i) => i.str)
        .join(" ")
        .trim(),
    )
    .filter(Boolean);

  const details: {
    title?: string;
    artist?: string;
    key?: string;
    order?: string;
    tempo?: Tempo;
  } = {};
  for (const line of header) {
    const titled = /^(.+?)\s*\[([^\],]+)(?:,[^\]]*)?\]$/.exec(line);
    const credited = /^\[(.+?)\](?:\s+by\s+.*)?$/.exec(line);
    if (!details.title && titled) {
      details.title = titled[1].trim();
      if (isChord(titled[2].trim())) details.key = titled[2].trim();
      details.tempo = tempoFrom(line);
    } else if (!details.artist && credited) {
      details.artist = credited[1].trim();
    } else if (!details.order && /^[\w-]+(?:×\d+)?(?:,\s*[\w-]+(?:×\d+)?)+$/u.test(line)) {
      details.order = line;
    }
  }
  return details;
}

type Tempo = Pick<ImportedSong, "bpm" | "timeSignature">;

/** "85 bpm, 4/4" or "Andamento: 67 … 4/4": the tempo and time signature in a chart's header. */
export function tempoFrom(text: string): Tempo {
  const tempo: Tempo = {};
  const bpm =
    /(\d{2,3}(?:[.,]\d)?)\s*bpm\b|\b(?:andamento|tempo|bpm)\s*:?\s*(\d{2,3}(?:[.,]\d)?)\b/i.exec(
      text,
    );
  const value = bpm && Number((bpm[1] ?? bpm[2])!.replace(",", "."));
  if (value && value >= 30 && value <= 300) tempo.bpm = value;
  const signature = TIME_SIGNATURES.find((s) =>
    new RegExp(`(^|[^\\d/])${s}($|[^\\d/])`).test(text),
  );
  if (signature) tempo.timeSignature = signature;
  return tempo;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
