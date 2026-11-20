import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";

import type { ParsedSong, Segment } from "@/lib/chordpro";

import { ChordPopover, type ChordAnchor } from "./ChordPopover";

interface Chunk extends Segment {
  key: number;
}

/**
 * Splits a line into word-sized chunks, each carrying the chord (if any) played
 * on it, so long lines wrap between words with every chord still above its word.
 */
function toChunks(segments: Segment[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (const segment of segments) {
    const words = segment.text.match(/\S+\s*|\s+/g) ?? [""];
    words.forEach((text, i) =>
      chunks.push({
        key: chunks.length,
        text,
        ...(i === 0 && { chord: segment.chord, annotation: segment.annotation }),
      }),
    );
  }
  return chunks;
}

function ChordLabel({ chord, annotation }: Pick<Segment, "chord" | "annotation">) {
  if (chord)
    return (
      <button
        type="button"
        data-chord-name={chord}
        className="text-chord cursor-pointer rounded font-bold hover:underline"
      >
        {chord}
      </button>
    );
  if (annotation) return <span className="text-stone-400 dark:text-stone-500">{annotation}</span>;
  return null;
}

/**
 * Chord names hang over the words after them instead of pushing them apart, so a
 * long "Em7(11)/B" doesn't open a gap in the lyric. Where two chords on the same
 * row would touch, the second one's word is moved right just enough. This needs
 * real text widths, so it runs after layout and again whenever the sheet resizes
 * (a new text size or screen width).
 */
function useChordSpacing(song: ParsedSong) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;

    const space = () => {
      const labels = [...sheet.querySelectorAll<HTMLElement>("[data-chord]")];
      for (const label of labels) label.parentElement!.style.marginLeft = "";
      const gap = parseFloat(getComputedStyle(sheet).fontSize) * 0.5;

      let previous: { right: number; top: number; line: Element | null } | null = null;
      for (const label of labels) {
        const chunk = label.parentElement!;
        const line = chunk.parentElement;
        let rect = label.getBoundingClientRect();
        const sameRow = previous && previous.line === line && Math.abs(rect.top - previous.top) < 1;
        if (previous && sameRow && rect.left < previous.right + gap) {
          chunk.style.marginLeft = `${previous.right + gap - rect.left}px`;
          const moved = label.getBoundingClientRect();
          // Pushed onto the next row, where nothing collides: no gap needed after all.
          if (Math.abs(moved.top - rect.top) >= 1) chunk.style.marginLeft = "";
          rect = label.getBoundingClientRect();
        }
        previous = { right: rect.right, top: rect.top, line };
      }
    };

    space();
    let width = sheet.clientWidth;
    let fontSize = getComputedStyle(sheet).fontSize;
    const observer = new ResizeObserver(() => {
      const nextFont = getComputedStyle(sheet).fontSize;
      if (sheet.clientWidth === width && nextFont === fontSize) return;
      width = sheet.clientWidth;
      fontSize = nextFont;
      space();
    });
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [song]);

  return ref;
}

/**
 * Shows a chord's diagram next to its name: hovering with a mouse previews it, and
 * a click or tap pins it until it's dismissed. One set of handlers on the sheet
 * serves every chord name in it; tapping a marked line outside a chord starts
 * playback from that line.
 */
function useSheetInteractions(onLinePlay?: (line: number) => void) {
  const [anchor, setAnchor] = useState<ChordAnchor | null>(null);
  const close = useCallback(() => setAnchor(null), []);

  const chordAt = (event: { target: EventTarget | null }) =>
    event.target instanceof Element ? event.target.closest<HTMLElement>("[data-chord-name]") : null;

  const handlers = {
    onPointerOver: (event: PointerEvent) => {
      const label = chordAt(event);
      if (event.pointerType !== "mouse" || !label) return;
      setAnchor((current) =>
        current?.pinned
          ? current
          : { chord: label.dataset.chordName!, element: label, pinned: false },
      );
    },
    onPointerOut: (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !chordAt(event)) return;
      setAnchor((current) => (current?.pinned ? current : null));
    },
    onClick: (event: MouseEvent) => {
      const label = chordAt(event);
      if (label) {
        const chord = label.dataset.chordName!;
        setAnchor((current) =>
          current?.pinned && current.chord === chord
            ? null
            : { chord, element: label, pinned: true },
        );
        return;
      }
      if (!onLinePlay || anchor?.pinned) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const line =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-line][data-synced]")
          : null;
      if (line) onLinePlay(Number(line.dataset.line));
    },
  };

  const popover = anchor && <ChordPopover anchor={anchor} onClose={close} />;
  return { handlers, popover };
}

export function SongSheet({
  song,
  onLineTap,
  marks,
  syncedLines,
  onLinePlay,
}: {
  song: ParsedSong;
  /**
   * While syncing the page to the audio: called with the tapped line's index in the
   * written song, instead of chord names opening their diagrams.
   */
  onLineTap?: (line: number) => void;
  /** Shown beside lines while syncing: the times they're marked at, by written line. */
  marks?: Map<number, string>;
  /** Written line indices with saved sync marks that can be tapped to jump & play. */
  syncedLines?: ReadonlySet<number>;
  /** Called when a marked line is tapped during normal viewing to play from that mark. */
  onLinePlay?: (line: number) => void;
}) {
  const ref = useChordSpacing(song);
  const syncing = Boolean(onLineTap);
  const { handlers, popover } = useSheetInteractions(syncing ? undefined : onLinePlay);
  // Every line carries its index in the written song, which audio sync marks refer to.
  const lineAttributes = (index: number) => {
    const source = song.sources?.[index] ?? index;
    const playable = !syncing && Boolean(onLinePlay && syncedLines?.has(source));
    return {
      "data-line": source,
      "data-marks": marks?.get(source),
      "data-synced": playable ? "" : undefined,
      title: playable ? "Tap to play from this line" : undefined,
    };
  };
  const tapLine = (event: MouseEvent) => {
    const line = (event.target as Element).closest<HTMLElement>("[data-line]");
    if (line) onLineTap?.(Number(line.dataset.line));
  };
  return (
    // Spacing groups each chord row with its own lyric: a tight gap between them,
    // a wider one before the next pair, so chords never seem to belong to the line above.
    <div
      ref={ref}
      className="leading-[1.4]"
      data-syncing={syncing || undefined}
      {...(syncing ? { onClick: tapLine } : handlers)}
    >
      {!syncing && popover}
      {song.lines.map((line, index) => {
        switch (line.type) {
          case "empty":
            return <div key={index} {...lineAttributes(index)} className="h-[1em]" />;

          case "section":
            return (
              <div
                key={index}
                {...lineAttributes(index)}
                className="mt-[1.6em] mb-[0.5em] border-l-[3px] border-amber-500 pl-2.5 text-[0.8em] leading-tight font-semibold text-stone-500 first:mt-0 dark:text-stone-400"
              >
                {line.label}
              </div>
            );

          case "tab":
            return (
              <pre
                key={index}
                {...lineAttributes(index)}
                className="my-[0.4em] overflow-x-auto font-mono text-[0.8em] leading-tight"
              >
                {line.lines.join("\n")}
              </pre>
            );

          case "chords":
            return (
              <div
                key={index}
                {...lineAttributes(index)}
                className="mt-[0.6em] flex flex-wrap gap-x-[1.2em]"
              >
                {line.segments.map((segment, i) => (
                  <ChordLabel key={i} {...segment} />
                ))}
              </div>
            );

          case "lyrics": {
            const hasChords = line.segments.some((s) => s.chord || s.annotation);
            if (!hasChords)
              return (
                <div
                  key={index}
                  {...lineAttributes(index)}
                  className="mt-[0.2em] whitespace-pre-wrap"
                >
                  {line.segments.map((s) => s.text).join("")}
                </div>
              );
            return (
              <div
                key={index}
                {...lineAttributes(index)}
                className="mt-[0.6em] flex flex-wrap items-end"
              >
                {toChunks(line.segments).map((chunk) => (
                  // The top padding is the chord row; the chord itself is positioned
                  // over it so it can overhang the following words.
                  <span
                    key={chunk.key}
                    className="relative inline-block pt-[1.25em] whitespace-pre"
                  >
                    {(chunk.chord || chunk.annotation) && (
                      <span data-chord className="absolute top-0 left-0 z-10 whitespace-nowrap">
                        <ChordLabel chord={chunk.chord} annotation={chunk.annotation} />
                      </span>
                    )}
                    {/* A chord after the last word has no text under it; the zero-width
                        space still gives it a lyric row, so it stays up in the chord row. */}
                    {chunk.text || "\u200b"}
                  </span>
                ))}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
