import { Bell, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { useUserId } from "@/hooks/useOwned";
import { personName, useAcceptBandmate, useBandmates, useEndBandmate } from "@/lib/bandmates";
import {
  gigsOnSameDay,
  useAnswerInvitation,
  useDismissDeparture,
  useGigDepartures,
  useGigInvitations,
} from "@/lib/invitations";
import { formatGigDate, useSetlists } from "@/lib/setlists";
import { useMarkSongShareSeen, useSongShares } from "@/lib/songShares";
import { useSongs } from "@/lib/songs";

import { Avatar } from "./Avatar";

const accept =
  "inline-flex min-h-9 items-center rounded-full bg-amber-500 px-3.5 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-60";
const decline =
  "inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-60 dark:text-stone-300 dark:hover:bg-stone-800";

/**
 * The bell in the app header: gig invitations to accept or decline (warning when
 * you're already on another gig that day), bandmate requests, and songs newly
 * shared with you, and bandmates who left one of your gigs. A count on the bell says how many are waiting.
 */
export function Notifications() {
  const me = useUserId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const invitations = useGigInvitations().data ?? [];
  const setlists = useSetlists().data;
  const answer = useAnswerInvitation();
  const { incoming } = useBandmates(me);
  const acceptBandmate = useAcceptBandmate();
  const endBandmate = useEndBandmate(me);
  const songs = useSongs().data;
  const newSongs = (useSongShares().data ?? []).flatMap((share) => {
    const song = songs?.find((s) => s.id === share.song_id);
    return share.owner_id !== me && !share.seen_at && song ? [{ share, song }] : [];
  });
  const markSongSeen = useMarkSongShareSeen();
  const departures = useGigDepartures().data ?? [];
  const dismissDeparture = useDismissDeparture();

  const count = invitations.length + incoming.length + newSongs.length + departures.length;
  const error = (
    answer.error ??
    acceptBandmate.error ??
    endBandmate.error ??
    dismissDeparture.error
  )?.message;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? `Notifications, ${count} new` : "Notifications"}
        className="relative flex size-10 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 aria-expanded:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 dark:aria-expanded:bg-stone-800"
      >
        <Bell className="size-5" aria-hidden />
        {count > 0 && (
          <span className="absolute top-0.5 right-0.5 flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] leading-none font-bold text-stone-950 tabular-nums ring-2 ring-white dark:ring-stone-950">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute top-full right-0 z-50 mt-2 max-h-[min(32rem,calc(100dvh-6rem))] w-[28rem] max-sm:fixed max-sm:inset-x-3 max-sm:w-auto overflow-y-auto rounded-2xl border border-stone-200 bg-white p-2 shadow-xl dark:border-stone-700 dark:bg-stone-900"
        >
          <h2 className="px-3 pt-2 pb-1 font-bold">Notifications</h2>
          {error && <p className="px-3 py-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
          {count === 0 && (
            <p className="px-3 pt-1 pb-3 text-stone-500 dark:text-stone-400">
              Nothing new. Gig invitations and bandmate requests show up here.
            </p>
          )}
          <ul>
            {invitations.map((invitation) => {
              const clashes = gigsOnSameDay(invitation, setlists);
              return (
                <Item
                  key={invitation.share_id}
                  avatar={
                    <Avatar
                      src={invitation.owner_avatar}
                      name={invitation.owner_name}
                      className="size-10 text-base"
                    />
                  }
                >
                  <p>
                    <strong>{invitation.owner_name || "A bandmate"}</strong> invited you to play{" "}
                    <strong>{invitation.name}</strong>
                  </p>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {formatGigDate(invitation.gig_date)}
                  </p>
                  {clashes.length > 0 && (
                    <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>
                        You're already on {clashes.map((s) => `“${s.name}”`).join(" and ")} that
                        day.
                      </span>
                    </p>
                  )}
                  <div className="mt-2 flex gap-1">
                    <button
                      type="button"
                      className={accept}
                      disabled={answer.isPending}
                      onClick={() =>
                        answer.mutate(
                          { invitation, answer: "accepted" },
                          {
                            onSuccess: () => {
                              setOpen(false);
                              navigate(`/setlists/${invitation.setlist_id}`);
                            },
                          },
                        )
                      }
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className={decline}
                      disabled={answer.isPending}
                      onClick={() => answer.mutate({ invitation, answer: "declined" })}
                    >
                      Decline
                    </button>
                  </div>
                </Item>
              );
            })}

            {incoming.map((person) => (
              <Item
                key={person.id}
                avatar={
                  <Avatar
                    src={person.avatar_url}
                    name={personName(person)}
                    className="size-10 text-base"
                  />
                }
              >
                <p>
                  <strong>{personName(person, "Someone")}</strong> wants to be your bandmate
                </p>
                <div className="mt-2 flex gap-1">
                  <button
                    type="button"
                    className={accept}
                    onClick={() => acceptBandmate.mutate(person.id)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className={decline}
                    onClick={() => endBandmate.mutate(person.id)}
                  >
                    Decline
                  </button>
                </div>
              </Item>
            ))}

            {departures.map((departure) => (
              <Item
                key={departure.id}
                avatar={
                  <Avatar
                    src={departure.person_avatar}
                    name={departure.person_name}
                    className="size-10 text-base"
                  />
                }
                onDismiss={() => dismissDeparture.mutate(departure)}
              >
                <p>
                  <strong>{departure.person_name || "A bandmate"}</strong> left{" "}
                  <strong>{departure.name}</strong>
                </p>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  {formatGigDate(departure.gig_date)}
                </p>
                <Link
                  to={`/setlists/${departure.setlist_id}`}
                  onClick={() => {
                    setOpen(false);
                    dismissDeparture.mutate(departure);
                  }}
                  className={`${accept} mt-2`}
                >
                  Open gig
                </Link>
              </Item>
            ))}

            {newSongs.map(({ share, song }) => (
              <Item
                key={share.id}
                avatar={<Avatar src={null} name={share.owner_name} className="size-10 text-base" />}
                onDismiss={() => markSongSeen.mutate(share.id)}
              >
                <p>
                  <strong>{share.owner_name || "A bandmate"}</strong> shared{" "}
                  <strong>{song.title}</strong> with you
                </p>
                <Link
                  to={`/songs/${song.id}`}
                  onClick={() => setOpen(false)}
                  className={`${accept} mt-2`}
                >
                  Open
                </Link>
              </Item>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Item({
  avatar,
  onDismiss,
  children,
}: {
  avatar: ReactNode;
  /** Shows a ✕ that clears it. */
  onDismiss?: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3 rounded-xl px-3 py-2.5 [&+&]:border-t [&+&]:border-stone-100 dark:[&+&]:border-stone-800">
      {avatar}
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          aria-label="Dismiss"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </li>
  );
}
