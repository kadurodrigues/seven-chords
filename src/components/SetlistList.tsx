import { Archive, ArchiveRestore, ChevronDown, Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import {
  formatGigDate,
  gigWhen,
  parseGigDate,
  todayIso,
  useArchiveSetlist,
  useEntries,
  useSetlists,
  type Setlist,
} from "@/lib/setlists";
import { useUserId } from "@/hooks/useOwned";
import { usePeople } from "@/lib/bandmates";
import { fullName } from "@/lib/profiles";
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

  const archive = useArchiveSetlist();
  const today = todayIso();
  const all = setlists.data ?? [];
  // Archived ones, yours or a bandmate's, wait in their own section at the bottom.
  const archived = all.filter((s) => s.archived_at);
  const current = all.filter((s) => !s.archived_at);
  const own = current.filter((s) => s.user_id === me);
  const upcoming = own.filter((s) => s.gig_date >= today).reverse();
  // Gigs bandmates invited you to that are still ahead, soonest first. Once played
  // they join your own in Past, to look back at what was played.
  const others = current.filter((s) => s.user_id !== me);
  const sharedWithMe = others.filter((s) => s.gig_date >= today).reverse();
  const past = current.filter((s) => s.gig_date < today);
  const people = usePeople().data;
  // A bandmate's setlist: their invitation, with their name as their profile has it now.
  const shareFor = (id: string) => {
    const setlist = all.find((s) => s.id === id);
    if (!setlist || setlist.user_id === me) return undefined;
    const share = shares.data?.find((s) => s.setlist_id === id && s.owner_id !== me);
    const name = fullName(people?.get(setlist.user_id));
    return share && name ? { ...share, owner_name: name } : share;
  };
  const songCount = (id: string) => entries.data?.filter((e) => e.setlist_id === id).length ?? 0;
  // How many bandmates said they're playing it.
  const sharedCount = (id: string) =>
    shares.data?.filter((s) => s.setlist_id === id && s.status === "accepted").length ?? 0;
  const share = { onShare: setSharing, sharedCount };
  const archiveAction = (label: "Archive" | "Unarchive") => (setlist: Setlist) =>
    archive.mutate({ id: setlist.id, archived: label === "Archive" });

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
            title="Invited to"
            setlists={sharedWithMe}
            songCount={songCount}
            shareFor={shareFor}
          />
          <Group title="Upcoming" setlists={upcoming} songCount={songCount} {...share} />
          {/* A played gig can't be shared any more; it can be archived instead. */}
          <Group
            title="Past"
            setlists={past}
            songCount={songCount}
            shareFor={shareFor}
            action={{
              label: "Archive",
              onClick: archiveAction("Archive"),
              only: (setlist) => setlist.user_id === me,
            }}
          />
          {archived.length > 0 && (
            <details className="group mb-6">
              <summary className="mb-1 flex cursor-pointer list-none items-center gap-1 text-sm font-bold text-stone-400">
                Archived ({archived.length})
                <ChevronDown
                  className="size-4 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <Group
                title=""
                setlists={archived}
                songCount={songCount}
                shareFor={shareFor}
                action={{
                  label: "Unarchive",
                  onClick: archiveAction("Unarchive"),
                  only: (setlist) => setlist.user_id === me,
                }}
              />
            </details>
          )}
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
  action,
}: {
  title: string;
  setlists: Setlist[];
  songCount: (id: string) => number;
  /** A button at the end of each row, e.g. Archive; `only` picks which rows get it. */
  action?: {
    label: "Archive" | "Unarchive";
    onClick: (setlist: Setlist) => void;
    only?: (setlist: Setlist) => boolean;
  };
  /** For setlists shared with you: who shared it, and whether it's new. */
  shareFor?: (id: string) => Share | undefined;
  /** For your own setlists: opens the invite dialog, with how many are playing. */
  onShare?: (setlist: Setlist) => void;
  sharedCount?: (id: string) => number;
}) {
  if (setlists.length === 0) return null;
  return (
    <section className="mb-6">
      {title && <h2 className="mb-1 text-sm font-bold text-stone-400">{title}</h2>}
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
                    {share && `, by ${share.owner_name || "a bandmate"}`}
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
              {action && (action.only?.(setlist) ?? true) && (
                <button
                  type="button"
                  onClick={() => action.onClick(setlist)}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800 active:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                  aria-label={`${action.label} ${setlist.name}`}
                  title={action.label}
                >
                  {action.label === "Archive" ? (
                    <Archive className="size-5" aria-hidden />
                  ) : (
                    <ArchiveRestore className="size-5" aria-hidden />
                  )}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Opens the invite dialog from the list; shows how many bandmates are playing. */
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
      aria-label={count > 0 ? `Invite to ${name}, ${count} playing` : `Invite to ${name}`}
      title="Invite bandmates"
    >
      <UserPlus className="size-5" aria-hidden />
      {count > 0 && <span className="text-sm font-semibold tabular-nums">{count}</span>}
    </button>
  );
}
