import { useLayoutEffect, useRef } from "react";

import type { ParsedSong, Segment } from "@/lib/chordpro";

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
  if (chord) return <span className="text-chord font-bold">{chord}</span>;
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

export function SongSheet({ song }: { song: ParsedSong }) {
  const ref = useChordSpacing(song);
  return (
    <div ref={ref} className="leading-snug">
      {song.lines.map((line, index) => {
        switch (line.type) {
          case "empty":
            return <div key={index} className="h-[1em]" />;

          case "section":
            return (
              <div
                key={index}
                className="mt-[0.6em] mb-[0.2em] text-[0.75em] font-semibold tracking-wider text-stone-500 uppercase first:mt-0 dark:text-stone-400"
              >
                {line.label}
              </div>
            );

          case "tab":
            return (
              <pre
                key={index}
                className="my-[0.4em] overflow-x-auto font-mono text-[0.8em] leading-tight"
              >
                {line.lines.join("\n")}
              </pre>
            );

          case "chords":
            return (
              <div key={index} className="flex flex-wrap gap-x-[1.2em]">
                {line.segments.map((segment, i) => (
                  <ChordLabel key={i} {...segment} />
                ))}
              </div>
            );

          case "lyrics": {
            const hasChords = line.segments.some((s) => s.chord || s.annotation);
            if (!hasChords)
              return (
                <div key={index} className="whitespace-pre-wrap">
                  {line.segments.map((s) => s.text).join("")}
                </div>
              );
            return (
              <div key={index} className="mt-[0.15em] flex flex-wrap items-end">
                {toChunks(line.segments).map((chunk) => (
                  // The top padding is the chord row; the chord itself is positioned
                  // over it so it can overhang the following words.
                  <span key={chunk.key} className="relative inline-block pt-[1.3em] whitespace-pre">
                    {(chunk.chord || chunk.annotation) && (
                      <span data-chord className="absolute top-0 left-0 whitespace-nowrap">
                        <ChordLabel chord={chunk.chord} annotation={chunk.annotation} />
                      </span>
                    )}
                    {chunk.text}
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
