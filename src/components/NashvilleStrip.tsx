import { nashvilleNumbers } from "@/lib/nashville";

/**
 * The key's Nashville numbers above the lyrics: when the leader calls "go to the 4",
 * the chord to play is right there. `chartKey` is the key of the chords on the chart,
 * so with a capo on they're the shapes being fingered.
 */
export function NashvilleStrip({ chartKey, capo }: { chartKey: string; capo: number }) {
  const numbers = nashvilleNumbers(chartKey);
  if (numbers.length === 0) return null;
  return (
    <section
      aria-label={`Nashville numbers in ${chartKey}`}
      className="mx-auto mb-4 max-w-6xl px-5"
    >
      <div className="rounded-2xl bg-stone-50 px-2 pt-1.5 pb-2 dark:bg-stone-900/70">
        <p className="px-1 pb-1 text-xs text-stone-500 dark:text-stone-400">
          Numbers in <span className="text-chord font-semibold">{chartKey}</span>
          {capo > 0 && " shapes"}
        </p>
        <ol className="grid grid-cols-7 gap-1 sm:max-w-xl sm:gap-2">
          {numbers.map(({ number, chord }) => (
            <li
              key={number}
              className="flex flex-col items-center rounded-xl bg-white py-1.5 dark:bg-stone-950"
            >
              <span className="text-2xl leading-none font-bold tabular-nums">{number}</span>
              <span
                className={`text-chord mt-1 font-bold whitespace-nowrap ${
                  chord.length > 4 ? "text-[0.7rem] sm:text-sm" : "text-sm"
                }`}
              >
                {chord}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
