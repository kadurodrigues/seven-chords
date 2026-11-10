import { Play } from "lucide-react";
import { Link } from "react-router";

import { gigWhen, parseGigDate, todayIso, useEntries, useSetlists } from "@/lib/setlists";

/** The nearest upcoming setlist, ready to play; nothing when no gig is coming up. */
export function NextGig() {
  const setlists = useSetlists();
  const entries = useEntries();
  const today = todayIso();
  // Setlists come latest first, so the last upcoming one is the soonest.
  const next = setlists.data?.filter((s) => s.gig_date >= today).at(-1);
  if (!next) return null;

  const count = entries.data?.filter((e) => e.setlist_id === next.id).length ?? 0;
  const date = parseGigDate(next.gig_date).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <section
      aria-label="Next gig"
      // Tighter on phones, so the setlists below still show on the first screen.
      className="mb-6 flex items-center gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-amber-950 sm:gap-4 sm:p-5 dark:bg-amber-500/15 dark:text-amber-50"
    >
      <Link to={`/setlists/${next.id}`} className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-amber-900 dark:text-amber-300">
          Next gig, {gigWhen(next.gig_date).toLowerCase()}
        </span>
        {/* Wraps to a second line rather than cutting off the venue at the end. */}
        <span className="mt-0.5 line-clamp-2 text-xl leading-tight font-bold sm:text-2xl">
          {next.name}
        </span>
        <span className="mt-1 block text-sm text-amber-900/85 sm:text-base dark:text-amber-100/80">
          {date}, {count === 1 ? "1 song" : `${count} songs`}
        </span>
      </Link>
      {count > 0 && (
        <Link
          to={`/setlists/${next.id}/play/1`}
          className="flex size-12 shrink-0 items-center sm:size-14 justify-center rounded-full bg-amber-500 text-stone-950 shadow-md shadow-amber-900/20 transition-transform hover:scale-105 active:scale-95"
          aria-label={`Play ${next.name}`}
          title={`Play ${next.name}`}
        >
          <Play className="ml-0.5 size-6 fill-current" aria-hidden />
        </Link>
      )}
    </section>
  );
}
