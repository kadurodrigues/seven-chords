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

export function SongSheet({ song }: { song: ParsedSong }) {
  return (
    <div className="leading-snug">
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
                  <span key={chunk.key} className="inline-flex flex-col">
                    {/* Padding keeps a chord over a short syllable from touching the next chord. */}
                    <span className={chunk.chord || chunk.annotation ? "pr-[0.4em]" : undefined}>
                      <ChordLabel chord={chunk.chord} annotation={chunk.annotation} />
                      {"​"}
                    </span>
                    <span className="whitespace-pre">{chunk.text}</span>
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
