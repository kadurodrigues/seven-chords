import { findShape } from "@/lib/shapes";

const STRINGS = 6;
const FRETS = 4;
const GAP = 10; // between strings and between frets
const LEFT = 12;
const TOP = 16;
const WIDTH = LEFT + GAP * (STRINGS - 1) + 8;
const HEIGHT = TOP + GAP * FRETS + 4;

/** A chord box: strings run top to bottom, low E on the left. */
export function ChordDiagram({ chord }: { chord: string }) {
  const shape = findShape(chord);
  const x = (string: number) => LEFT + string * GAP;
  const y = (fret: number) => TOP + (fret - 0.5) * GAP;

  return (
    <figure className="flex flex-col items-center">
      <figcaption
        className={`text-chord mb-0.5 max-w-full font-bold whitespace-nowrap ${
          // Long names such as "F#m7(11)/C#" step down a size to fit the panel.
          chord.length > 6 ? "text-xs" : chord.length > 4 ? "text-sm" : "text-base"
        }`}
      >
        {chord}
      </figcaption>
      {shape ? (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full max-w-24 text-stone-700 dark:text-stone-300"
          role="img"
          aria-label={`${chord} chord diagram`}
        >
          {/* Nut, or the starting fret number when the shape is up the neck. */}
          {shape.baseFret === 1 ? (
            <rect
              x={x(0)}
              y={TOP - 2}
              width={GAP * (STRINGS - 1)}
              height={2.5}
              fill="currentColor"
            />
          ) : (
            <text x={2} y={y(1) + 2.5} fontSize={7} fill="currentColor">
              {shape.baseFret}
            </text>
          )}

          {Array.from({ length: FRETS + 1 }, (_, fret) => (
            <line
              key={`fret-${fret}`}
              x1={x(0)}
              x2={x(STRINGS - 1)}
              y1={TOP + fret * GAP}
              y2={TOP + fret * GAP}
              stroke="currentColor"
              strokeWidth={0.6}
            />
          ))}
          {Array.from({ length: STRINGS }, (_, string) => (
            <line
              key={`string-${string}`}
              x1={x(string)}
              x2={x(string)}
              y1={TOP}
              y2={TOP + FRETS * GAP}
              stroke="currentColor"
              strokeWidth={0.6}
            />
          ))}

          {/* Open and muted strings above the nut. */}
          {shape.frets.map((fret, string) =>
            fret === 0 ? (
              <circle
                key={`open-${string}`}
                cx={x(string)}
                cy={TOP - 6}
                r={2.2}
                fill="none"
                stroke="currentColor"
                strokeWidth={0.8}
              />
            ) : fret < 0 ? (
              <text
                key={`muted-${string}`}
                x={x(string)}
                y={TOP - 3.5}
                fontSize={7}
                textAnchor="middle"
                fill="currentColor"
              >
                ×
              </text>
            ) : null,
          )}

          {shape.barres.map((fret) => {
            const strings = shape.frets.flatMap((f, s) => (f === fret ? [s] : []));
            const first = Math.min(...strings);
            const last = Math.max(...strings);
            return (
              <rect
                key={`barre-${fret}`}
                x={x(first) - 3}
                y={y(fret) - 3}
                width={x(last) - x(first) + 6}
                height={6}
                rx={3}
                className="fill-chord"
              />
            );
          })}

          {shape.frets.map((fret, string) =>
            fret > 0 && !shape.barres.includes(fret) ? (
              <circle
                key={`dot-${string}`}
                cx={x(string)}
                cy={y(fret)}
                r={3.3}
                className="fill-chord"
              />
            ) : null,
          )}
        </svg>
      ) : (
        <div className="flex aspect-square w-full max-w-24 items-center justify-center text-xs text-stone-400">
          no shape
        </div>
      )}
    </figure>
  );
}
