import { Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import {
  formatGigDate,
  gigWhen,
  parseGigDate,
  todayIso,
  useEntries,
  useSetlists,
  type Setlist,
} from "@/lib/setlists";
import { useUserId } from "@/hooks/useOwned";
import { useShares, type Share } from "@/lib/shares";

import { SetlistDialog } from "./SetlistDialog";
import { ShareDialog } from "./ShareDialog";
import { primaryButton } from "./ui";

/** The Setlists tab: upcoming gigs soonest first, then past gigs latest first. */
export function SetlistList() {
  const setlists = useSetlists();
  const entries = useEntries();
  const shares = useShares();
  const me = useUserId();
  const [creating, setCreating] = useState(false);
  const [sharing, setSharing] = useState<Setlist | null>(null);

  const today = todayIso();
  const all = setlists.data ?? [];
  const own = all.filter((s) => s.user_id === me);
  const upcoming = own.filter((s) => s.gig_date >= today).reverse();
  const past = own.filter((s) => s.gig_date < today);
  // Bandmates' setlists: upcoming gigs soonest first, then past ones.
  const others = all.filter((s) => s.user_id !== me);
  const sharedWithMe = [
    ...others.filter((s) => s.gig_date >= today).reverse(),
    ...others.filter((s) => s.gig_date < today),
  ];
  const shareFor = (id: string) =>
    shares.data?.find((s) => s.setlist_id === id && s.owner_id !== me);
  const songCount = (id: string) => entries.data?.filter((e) => e.setlist_id === id).length ?? 0;
  const sharedCount = (id: string) => shares.data?.filter((s) => s.setlist_id === id).length ?? 0;
  const share = { onShare: setSharing, sharedCount };

  return (
    <section>
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => setCreating(true)} className={primaryButton}>
          <Plus className="size-5" aria-hidden /> New setlist
        </button>
      </div>
      {creating && <SetlistDialog onClose={() => setCreating(false)} />}
      {sharing && <ShareDialog setlist={sharing} onClose={() => setSharing(null)} />}

      {setlists.isPending ? (
        <p className="py-16 text-center text-stone-500">Loading setlists…</p>
      ) : setlists.isError && !setlists.data ? (
        <p className="py-16 text-center text-red-600">
          Couldn't load setlists: {setlists.error.message}
        </p>
      ) : all.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
          <p className="mb-2 text-lg font-semibold">No setlists yet</p>
          <p className="mx-auto max-w-sm text-stone-500 dark:text-stone-400">
            Make one for your next gig, then add the songs you'll play in order.
          </p>
        </div>
      ) : (
        <>
          <Group
            title="Shared with me"
            setlists={sharedWithMe}
            songCount={songCount}
            shareFor={shareFor}
          />
          <Group title="Upcoming" setlists={upcoming} songCount={songCount} {...share} />
          <Group title="Past" setlists={past} songCount={songCount} {...share} />
        </>
      )}
    </section>
  );
}

function Group({
  title,
  setlists,
  songCount,
  shareFor,
  onShare,
  sharedCount,
}: {
  title: string;
  setlists: Setlist[];
  songCount: (id: string) => number;
  /** For setlists shared with you: who shared it, and whether it's new. */
  shareFor?: (id: string) => Share | undefined;
  /** For your own setlists: opens the share dialog, with how many have it. */
  onShare?: (setlist: Setlist) => void;
  sharedCount?: (id: string) => number;
}) {
  if (setlists.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-1 text-sm font-bold text-stone-400">{title}</h2>
      <ul>
        {setlists.map((setlist) => {
          const count = songCount(setlist.id);
          const date = parseGigDate(setlist.gig_date);
          const when = gigWhen(setlist.gig_date);
          const share = shareFor?.(setlist.id);
          const isNew = Boolean(share && !share.seen_at);
          return (
            <li key={setlist.id} className="-mx-2 flex items-center gap-1">
              <Link
                to={`/setlists/${setlist.id}`}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-4 rounded-xl px-2 py-2 hover:bg-stone-50 dark:hover:bg-stone-900"
              >
                {/* The gig date as a calendar tile, as the song list shows keys. */}
                <span
                  className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-xl leading-none ${
                    when === "Played"
                      ? "bg-stone-100 text-stone-500 dark:bg-stone-900 dark:text-stone-400"
                      : "text-chord bg-amber-100/70 dark:bg-amber-500/10"
                  }`}
                  title={formatGigDate(setlist.gig_date)}
                >
                  <span className="text-[11px] font-semibold">
                    {date.toLocaleDateString(undefined, { month: "short" })}
                  </span>
                  <span className="mt-0.5 text-lg font-bold">{date.getDate()}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-lg font-semibold">{setlist.name}</span>
                    {isNew && (
                      <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-stone-950">
                        New
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-stone-500 dark:text-stone-400">
                    {when === "Played" ? formatGigDate(setlist.gig_date) : when},{" "}
                    {count === 1 ? "1 song" : `${count} songs`}
                    {shareFor && `, from ${share?.owner_name || "a bandmate"}`}
                  </span>
                </span>
              </Link>
              {onShare && (
                <SharedButton
                  count={sharedCount?.(setlist.id) ?? 0}
                  name={setlist.name}
                  onClick={() => onShare(setlist)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Opens the share dialog from the list; shows how many bandmates have the setlist. */
function SharedButton({
  count,
  name,
  onClick,
}: {
  count: number;
  name: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 active:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
      aria-label={count > 0 ? `Share ${name}, shared with ${count}` : `Share ${name}`}
      title="Share with bandmates"
    >
      <UserPlus className="size-5" aria-hidden />
      {count > 0 && <span className="text-sm font-semibold tabular-nums">{count}</span>}
    </button>
  );
}
