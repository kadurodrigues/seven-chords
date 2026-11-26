// Rebuilds a chord chart from a PDF set in an ordinary (proportional) font, as charts
// made by chart apps for worship bands are: chords in bold above the lyrics, their
// extensions raised ("E" with "sus4" above the line), sections in boxes with a band
// note at the side, often in two columns. A letter's position can't be counted in
// characters as with a fixed-width chart, so each chord is placed over the lyric
// character it starts above, and the text is then converted like a paste.
//
// Some of these PDFs draw a chord's sharp as a small shape rather than a character:
// such shapes are read as sharps, or as flats in a key written with flats.

import { isChord } from "./chords";
import { tempoFrom, type ImportedSong, type PdfPage, type PdfShape } from "./pdfLayout";

interface Piece {
  str: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

interface Row {
  y: number;
  size: number;
  pieces: Piece[];
}

/** Anything this near the bottom of the page is a footer, such as the page number. */
const FOOTER = 30;
const FLAT_KEYS = new Set(["F", "Dm", "Gm", "Cm", "Fm"]);
/** "Página: 1/2", "Page 2 of 3". */
const PAGE_NUMBER = /\b(p[áa]gina|page|p[áa]g\.)\s*:?\s*\d+\s*(\/|of|de)\s*\d+/i;
const KEY = /\b(?:tom|key|tonalidade)\s*:\s*([A-G](?:#|b)?m?)(?=\s|$|,)/i;
/** A section's short name in an arrangement order: "V1", "R1", "Co", "F". */
const ORDER_CODE = /^[A-Z][A-Za-z]?\d{0,2}(×\d+)?$/;

export function songFromProportionalPdf(pages: PdfPage[]): ImportedSong {
  const text = pages.flatMap((page) => page.items).filter((item) => item.str.trim());
  if (text.length === 0) throw new Error("No chord chart found: the PDF has no text.");
  const body = median(text.map((item) => item.size ?? 12));

  // The header: title, artist, key and arrangement order on page one, and the
  // title and page number again on the pages after.
  const firstRows = groupRows(pieces(pages[0]!, "#"));
  const titleSize = Math.max(...firstRows.map((r) => r.size));
  const titleRow = firstRows.find((r) => r.size === titleSize)!;
  const title = rowText(titleRow, (p) => p.size === titleSize);
  const song: ImportedSong = { title: title || undefined, content: "" };
  const titleX = Math.min(...titleRow.pieces.map((p) => p.x));
  const below = firstRows.find((r) => r.y < titleRow.y && titleRow.y - r.y < titleSize * 2);
  if (below) {
    const artist = leadingText(below, titleX);
    if (artist && !KEY.test(artist) && !PAGE_NUMBER.test(artist)) song.artist = artist;
  }
  const headerText = firstRows.map((r) => rowText(r)).join("\n");
  song.key = KEY.exec(headerText)?.[1];
  Object.assign(song, tempoFrom(headerText));
  const order = firstRows.map(orderOf).find(Boolean);

  const accidental = song.key && (song.key.includes("b") || FLAT_KEYS.has(song.key)) ? "b" : "#";
  const lines: string[] = order ? [`{comment: Order: ${order}}`, ""] : [];
  let chordRows = 0;

  for (const page of pages) {
    const all = groupRows(pieces(page, accidental));
    // Everything from the lowest header line up.
    const markers = all.filter(
      (row) =>
        PAGE_NUMBER.test(rowText(row)) ||
        (title && rowText(row).startsWith(title)) ||
        (page === pages[0] && (KEY.test(rowText(row)) || orderOf(row))),
    );
    const top = markers.length ? Math.min(...markers.map((r) => r.y)) - 2 : Infinity;
    const content = all.flatMap((row) => (row.y < top ? row.pieces : []));

    for (const column of columns(content, page.width, body)) {
      const rows = groupRows(column);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        if (isChordRow(row)) {
          chordRows++;
          const next = rows[i + 1];
          const under =
            next && kind(words(next), body) === "lyric" && row.y - next.y <= body * 1.2
              ? words(next)
              : null;
          lines.push(under ? withChords(under, row, body) : chordsOnly(row));
          if (under) i++;
          continue;
        }
        const text = words(row);
        if (text.pieces.length === 0) continue;
        switch (kind(text, body)) {
          case "section":
            lines.push("", `{comment: ${rowText(text, (p) => p.size >= body * 1.05)}}`);
            break;
          case "note":
            lines.push(`{comment: ${rowText(text)}}`);
            break;
          default:
            lines.push(layOut(text, body).text);
        }
      }
    }
  }

  if (chordRows === 0) throw new Error("No chord chart found: no line of chords in the PDF.");
  return {
    ...song,
    content: lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  };
}

/** The page's text and drawn accidentals, as pieces to lay out. */
function pieces(page: PdfPage, accidental: string): Piece[] {
  const text = page.items.flatMap((item): Piece[] => {
    const str = item.str.trim();
    if (!str || item.y <= FOOTER) return [];
    const perChar = item.str.length ? item.width / item.str.length : 0;
    const lead = item.str.length - item.str.trimStart().length;
    return [
      {
        str,
        x: item.x + lead * perChar,
        y: item.y,
        width: str.length * perChar,
        size: item.size ?? 12,
      },
    ];
  });
  const body = median(text.map((p) => p.size));
  const drawn = (page.shapes ?? []).flatMap((shape: PdfShape): Piece[] =>
    shape.y > FOOTER &&
    shape.width >= 1 &&
    shape.width <= body * 0.6 &&
    shape.height >= 2 &&
    shape.height <= body * 0.7
      ? [{ str: accidental, x: shape.x, y: shape.y, width: shape.width, size: shape.height * 2 }]
      : [],
  );
  return [...text, ...drawn];
}

const isAccidental = (piece: Piece) => piece.str === "#" || piece.str === "b";

/** A line without the drawn accidentals, which only belong in a line of chords. */
function words(row: Row): Row {
  const pieces = row.pieces.filter((p) => !isAccidental(p) && !/[[\]{}]/.test(p.str));
  return { ...row, pieces, size: Math.max(0, ...pieces.map((p) => p.size)) };
}

/**
 * Pieces into lines, top first. A smaller piece raised a little above a line, such
 * as the "sus4" of "Esus4" or a repeat count, belongs to that line.
 */
function groupRows(pieces: Piece[]): Row[] {
  const rows: Row[] = [];
  for (const piece of [...pieces].sort((a, b) => b.size - a.size || b.y - a.y)) {
    let best: Row | undefined;
    for (const row of rows) {
      const rise = piece.y - row.y;
      const fits =
        Math.abs(rise) <= 2 ||
        (piece.size < row.size * 0.9 && rise >= 0 && rise <= row.size * 0.75);
      if (fits && (!best || Math.abs(rise) < Math.abs(piece.y - best.y))) best = row;
    }
    if (best) best.pieces.push(piece);
    else rows.push({ y: piece.y, size: piece.size, pieces: [piece] });
  }
  for (const row of rows) row.pieces.sort((a, b) => a.x - b.x);
  return rows.sort((a, b) => b.y - a.y);
}

/** Pieces touching each other make one word or chord: "F", "#", "m", "7" is F#m7. */
function tokens(row: Row): Piece[][] {
  const out: Piece[][] = [];
  for (const piece of row.pieces) {
    const last = out.at(-1)?.at(-1);
    if (last && piece.x - (last.x + last.width) <= row.size * 0.2) out.at(-1)!.push(piece);
    else out.push([piece]);
  }
  return out;
}

const tokenText = (token: Piece[]) => token.map((p) => p.str).join("");

function isChordRow(row: Row): boolean {
  const all = tokens(row);
  return all.length > 0 && all.every((token) => isChord(tokenText(token)));
}

function kind(row: Row, body: number): "section" | "note" | "lyric" {
  if (row.size >= body * 1.05) return "section";
  if (row.size < body * 0.95) return "note";
  return "lyric";
}

function rowText(row: Row, keep: (piece: Piece) => boolean = () => true): string {
  return tokens({ ...row, pieces: row.pieces.filter(keep) })
    .map(tokenText)
    .join(" ")
    .trim();
}

/** The text at the start of a line, up to a wide gap: the artist under a title. */
function leadingText(row: Row, from: number): string {
  const start = row.pieces.filter((p) => p.x >= from - 3);
  const words: Piece[] = [];
  for (const piece of start) {
    const last = words.at(-1);
    if (last && piece.x - (last.x + last.width) > row.size * 2) break;
    words.push(piece);
  }
  return rowText({ ...row, pieces: words });
}

/** "V1, V2, R1×2, Co×4, F" from a row of section badges with raised repeat counts. */
function orderOf(row: Row): string | undefined {
  const codes = tokens(row).map((token) =>
    token
      .map((p, i) => (i > 0 && p.y - row.y > 1 && /^\d+$/.test(p.str) ? `×${p.str}` : p.str))
      .join(""),
  );
  return codes.length >= 3 &&
    codes.every((c) => ORDER_CODE.test(c)) &&
    codes.some((c) => !isChord(c))
    ? codes.join(", ")
    : undefined;
}

/**
 * Splits a page in two columns at an empty strip down its middle, when the right
 * side reads as a column of its own; otherwise the page is one column.
 */
function columns(pieces: Piece[], width: number, body: number): Piece[][] {
  if (pieces.length === 0) return [];
  const spans = pieces.map((p) => [p.x, p.x + p.width] as const).sort((a, b) => a[0] - b[0]);
  let reach = spans[0]![1];
  let split: number | undefined;
  let widest = 0;
  for (const [start, end] of spans.slice(1)) {
    const middle = (reach + start) / 2;
    if (
      start - reach >= body &&
      start - reach > widest &&
      middle > width * 0.3 &&
      middle < width * 0.7
    ) {
      widest = start - reach;
      split = middle;
    }
    reach = Math.max(reach, end);
  }
  if (split === undefined) return [pieces];
  const left = pieces.filter((p) => p.x < split);
  const right = pieces.filter((p) => p.x >= split);
  // A column has lines starting at its edge, not a chord or two out on their own.
  const edge = Math.min(...right.map((p) => p.x));
  const aligned = right.filter((p) => p.x - edge < 3).length;
  return left.length >= 3 && aligned >= 3 ? [left, right] : [pieces];
}

interface LaidOut {
  text: string;
  /** Where each character of the text starts on the page. */
  xs: number[];
  end: number;
}

/**
 * A line of words, a space wherever the page leaves room between them. Charts
 * spread the words apart to fit the chords above; one space is enough here.
 */
function layOut(row: Row, body: number): LaidOut {
  const space = body * 0.3;
  let text = "";
  const xs: number[] = [];
  let reach: number | undefined;
  for (const piece of row.pieces) {
    if (reach !== undefined && (piece.x - reach) / space >= 0.5) {
      text += " ";
      xs.push(reach);
    }
    const perChar = piece.width / piece.str.length;
    for (let c = 0; c < piece.str.length; c++) {
      text += piece.str[c];
      xs.push(piece.x + c * perChar);
    }
    reach = piece.x + piece.width;
  }
  return { text, xs, end: reach ?? 0 };
}

/** The lyric with each chord put in before the character it starts above. */
function withChords(lyric: Row, chords: Row, body: number): string {
  const line = layOut(lyric, body);
  const at = new Map<number, string[]>();
  for (const token of tokens(chords)) {
    const x = token[0]!.x;
    let index =
      x > line.end + 1
        ? line.text.length
        : Math.max(
            0,
            line.xs.findLastIndex((s) => s <= x + 1),
          );
    // In the room between two words: before the next word.
    if (line.text[index] === " ") index++;
    at.set(index, [...(at.get(index) ?? []), tokenText(token)]);
  }
  let out = "";
  for (let i = 0; i <= line.text.length; i++) {
    const here = at.get(i);
    if (here)
      out += (i === line.text.length && i > 0 ? " " : "") + here.map((c) => `[${c}]`).join("");
    out += line.text[i] ?? "";
  }
  return out;
}

function chordsOnly(row: Row): string {
  return tokens(row)
    .map((token) => `[${tokenText(token)}]`)
    .join(" ");
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 12;
}
