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
      className="mb-6 flex items-center gap-4 rounded-2xl bg-amber-100 p-5 text-amber-950 dark:bg-amber-500/15 dark:text-amber-50"
    >
      <Link to={`/setlists/${next.id}`} className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-amber-900 dark:text-amber-300">
          Next gig, {gigWhen(next.gig_date).toLowerCase()}
        </span>
        <span className="mt-0.5 block truncate text-2xl font-bold">{next.name}</span>
        <span className="mt-1 block text-amber-900/85 dark:text-amber-100/80">
          {date}, {count === 1 ? "1 song" : `${count} songs`}
        </span>
      </Link>
      {count > 0 && (
        <Link
          to={`/setlists/${next.id}/play/1`}
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-amber-500 text-stone-950 shadow-md shadow-amber-900/20 transition-transform hover:scale-105 active:scale-95"
          aria-label={`Play ${next.name}`}
          title={`Play ${next.name}`}
        >
          <Play className="ml-0.5 size-6 fill-current" aria-hidden />
        </Link>
      )}
    </section>
  );
}
