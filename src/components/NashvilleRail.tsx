import { nashvilleNumbers } from "@/lib/nashville";

/**
 * The key's Nashville numbers in a sticky column beside the lyrics, on every screen
 * size, so it stays in view while the song scrolls: when the leader calls "go to the
 * 4", the chord to play is right there. `chartKey` is the key of the chords on the
 * chart, so with a capo on they're the shapes being fingered.
 */
export function NashvilleRail({ chartKey, capo }: { chartKey: string; capo: number }) {
  const numbers = nashvilleNumbers(chartKey);
  if (numbers.length === 0) return null;
  return (
    <aside
      aria-label={`Nashville numbers in ${chartKey}`}
      className="sticky top-[calc(var(--header-offset,0px)+0.75rem)] max-h-[calc(100dvh-var(--header-offset,0px)-7.5rem)] w-13 shrink-0 overflow-y-auto rounded-2xl bg-stone-50 px-1 pt-1.5 pb-1 transition-[top,max-height] duration-200 [overflow-anchor:none] sm:w-16 sm:px-1.5 dark:bg-stone-900/70"
    >
      <p className="pb-1 text-center text-[0.65rem] leading-tight text-stone-500 dark:text-stone-400">
        <span className="text-chord font-semibold">{chartKey}</span>
        {capo > 0 && <span className="block">shapes</span>}
      </p>
      <ol className="grid gap-1">
        {numbers.map(({ number, chord }) => (
          <li
            key={number}
            className="flex flex-col items-center rounded-xl bg-white py-1 dark:bg-stone-950"
          >
            <span className="text-lg leading-none font-bold tabular-nums sm:text-xl">{number}</span>
            <span
              className={`text-chord mt-0.5 font-bold whitespace-nowrap ${
                chord.length > 4 ? "text-[0.65rem] sm:text-xs" : "text-xs sm:text-sm"
              }`}
            >
              {chord}
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
