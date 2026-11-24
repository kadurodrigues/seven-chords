import { createPortal } from "react-dom";
import { Check, CircleCheck, Clock, UsersRound, X } from "lucide-react";
import { Link } from "react-router";
import { useEffect, useState, type FormEvent } from "react";

import {
  bandmateEmail,
  personName,
  useBandmates,
  usePeople,
  useRefreshAfterShare,
  type Person as Bandmate,
} from "@/lib/bandmates";
import type { Setlist } from "@/lib/setlists";
import { looksLikeEmail, normalizeEmail, useInvite, useRemoveShare, useShares } from "@/lib/shares";
import { useInviteToSong, useSongShares } from "@/lib/songShares";
import type { Song } from "@/lib/songs";

import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { useConfirm } from "./ConfirmDialog";
import { field, iconButton, primaryButton } from "./ui";

/** Who a setlist is shared with: add a bandmate by email, or take someone off. */
export function ShareDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const shares = useShares();
  const invite = useInvite();
  const remove = useRemoveShare();
  return (
    <SharePeople
      name={setlist.name}
      noun="setlist"
      intro="Bandmates you share it with can open and play it on their own devices, but not change it."
      people={shares.data?.filter((s) => s.setlist_id === setlist.id) ?? []}
      invite={(email, ownerName) => invite.mutateAsync({ setlistId: setlist.id, email, ownerName })}
      inviting={invite.isPending}
      remove={(share) => remove.mutate({ share, leaving: false })}
      error={invite.error?.message ?? remove.error?.message}
      onClose={onClose}
    />
  );
}

/**
 * Shares a single song, outside any setlist. Send only: once shared, it stays
 * shared, so there's no list of who has it and no taking it back.
 */
export function SongShareDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const shares = useSongShares();
  const invite = useInviteToSong();
  return (
    <SharePeople
      name={song.title}
      noun="song"
      intro="Bandmates you share it with can play it on their own devices, with its recording, sync marks and Mixer parts, but not change it. Once shared, it stays shared."
      // Only to say "already has this song", never shown.
      people={shares.data?.filter((s) => s.song_id === song.id) ?? []}
      invite={(email, ownerName) => invite.mutateAsync({ songId: song.id, email, ownerName })}
      inviting={invite.isPending}
      error={invite.error?.message}
      onClose={onClose}
    />
  );
}

function fullNameOf(person: Bandmate | undefined): string | null {
  return person ? personName(person, "") || null : null;
}

interface Person {
  id: string;
  email: string;
  /** The account behind the email, once there is one: shows their name. */
  recipient_id: string | null;
  seen_at: string | null;
}

function SharePeople<P extends Person>({
  name,
  noun,
  intro,
  people,
  invite,
  inviting,
  remove,
  error: failure,
  onClose,
}: {
  name: string;
  noun: "setlist" | "song";
  intro: string;
  people: P[];
  invite: (email: string, ownerName: string) => Promise<unknown>;
  inviting: boolean;
  /** Lists who has it, each with Remove. Left out, the dialog only sends. */
  remove?: (person: P) => void;
  error?: string;
  onClose: () => void;
}) {
  const { user, profile } = useAuth();
  const { confirm, dialog } = useConfirm();
  const { bandmates } = useBandmates(user?.id);
  const names = usePeople().data;
  const refresh = useRefreshAfterShare();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  /** Who it was just shared with, confirmed until the next share starts. */
  const [sharedWith, setSharedWith] = useState<string | null>(null);
  /** The bandmate it's being shared with right now. */
  const [sharing, setSharing] = useState<string | null>(null);
  const ownerName = profile?.name ?? profile?.email?.split("@")[0] ?? "";

  /** Their name when their account is known, otherwise the email it went to. */
  const nameOf = (share: P) =>
    (share.recipient_id && fullNameOf(names?.get(share.recipient_id))) || share.email;
  const shareOf = (bandmate: Bandmate) => people.find((s) => s.recipient_id === bandmate.id);
  // Bandmates who have it are marked in the bandmate list; the rest (shared by email
  // with someone who isn't a bandmate, or has no account yet) are listed below it.
  const others = people.filter((s) => !bandmates.some((b) => b.id === s.recipient_id));

  const shareWithBandmate = async (bandmate: Bandmate) => {
    setProblem(null);
    setSharedWith(null);
    setSharing(bandmate.id);
    try {
      await invite(await bandmateEmail(bandmate.id), ownerName);
      setSharedWith(personName(bandmate));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't share it.");
    } finally {
      setSharing(null);
      refresh();
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = normalizeEmail(email);
    if (!looksLikeEmail(address)) return setProblem("Type the email your bandmate signs in with.");
    if (address === normalizeEmail(profile?.email ?? ""))
      return setProblem("That's your own email. Use a bandmate's.");
    if (people.some((s) => s.email === address))
      return setProblem(`${address} already has this ${noun}.`);
    setProblem(null);
    const added = await invite(address, ownerName).then(
      () => true,
      () => false,
    );
    if (!added) return;
    setEmail("");
    setSharedWith(address);
    refresh();
  };

  const stopSharing = async (share: P) => {
    const confirmed = await confirm({
      title: `Stop sharing with ${nameOf(share)}?`,
      message: `They won't see “${name}” anymore. You can share it with them again later.`,
      confirmLabel: "Stop sharing",
      destructive: true,
    });
    if (!confirmed) return;
    setSharedWith(null);
    remove?.(share);
  };

  // Escape closes the confirmation first, when it's open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !dialog && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onClose]);

  const error = problem ?? failure;

  // At the page root: opened from the song toolbar, whose blur would otherwise make
  // it a box for "fixed" and clip the dialog to the toolbar.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <div className="-mt-1 -mr-2 flex items-start gap-2">
          <h2 id="share-title" className="min-w-0 flex-1 pt-1 text-lg font-bold">
            Share “{name}”
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={iconButton}
            aria-label="Close"
            title="Close"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-stone-500 dark:text-stone-400">{intro}</p>

        {bandmates.length > 0 ? (
          <section className="mt-4">
            <h3 className="text-sm font-semibold text-stone-500 dark:text-stone-400">
              Your bandmates
            </h3>
            <ul className="mt-1 max-h-60 overflow-y-auto">
              {bandmates.map((bandmate) => (
                <li key={bandmate.id} className="flex items-center gap-3 py-1.5">
                  <Avatar
                    src={bandmate.avatar_url}
                    name={personName(bandmate)}
                    className="size-9 text-sm"
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {personName(bandmate)}
                  </span>
                  {shareOf(bandmate) ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="flex items-center gap-1 pl-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="size-4" aria-hidden /> Has it
                      </span>
                      {remove && (
                        <button
                          type="button"
                          onClick={() => void stopSharing(shareOf(bandmate)!)}
                          className="flex size-9 items-center justify-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"
                          aria-label={`Stop sharing with ${personName(bandmate)}`}
                          title="Stop sharing"
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      )}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void shareWithBandmate(bandmate)}
                      disabled={sharing !== null}
                      className="min-h-9 shrink-0 rounded-full bg-amber-500 px-3 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-60"
                    >
                      {sharing === bandmate.id ? "Sharing…" : "Share"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400">
            <UsersRound className="size-4 shrink-0" aria-hidden />
            <span>
              <Link
                to="/bandmates"
                className="font-semibold text-amber-700 underline-offset-2 hover:underline dark:text-amber-400"
              >
                Add bandmates
              </Link>{" "}
              to share by picking their name.
            </span>
          </p>
        )}

        <h3 className="mt-4 text-sm font-semibold text-stone-500 dark:text-stone-400">
          {bandmates.length > 0 ? "Or by email" : "By email"}
        </h3>
        <form onSubmit={submit} className="mt-1 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Bandmate's email</span>
            <input
              className={field}
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setProblem(null);
                setSharedWith(null);
              }}
              placeholder="The email they sign in with"
              autoComplete="off"
              autoCapitalize="none"
              maxLength={320}
              aria-invalid={Boolean(problem)}
              // With bandmates to pick from, no keyboard popping up over them.
              autoFocus={bandmates.length === 0}
            />
          </label>
          <button type="submit" className={primaryButton} disabled={inviting}>
            {inviting ? "Sharing…" : "Share"}
          </button>
        </form>
        {error ? (
          <p className="mt-2 text-red-600 dark:text-red-400">{error}</p>
        ) : (
          sharedWith && (
            <p
              role="status"
              className="mt-2 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400"
            >
              <CircleCheck className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">Shared with {sharedWith}</span>
            </p>
          )
        )}

        {remove && others.length > 0 && (
          <section className="mt-5">
            <h3 className="text-sm font-semibold text-stone-500 dark:text-stone-400">
              Shared with
            </h3>
            <ul className="mt-1">
              {others.map((share) => (
                <li key={share.id} className="-mr-2 flex items-center gap-3 py-1">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{nameOf(share)}</span>
                    <span className="flex items-center gap-1 text-sm text-stone-500 dark:text-stone-400">
                      {share.seen_at ? (
                        <>
                          <Check className="size-3.5" aria-hidden /> Opened it
                        </>
                      ) : (
                        <>
                          <Clock className="size-3.5" aria-hidden /> Hasn't opened it yet
                        </>
                      )}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => stopSharing(share)}
                    className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950 dark:hover:text-red-400"
                    aria-label={`Remove ${nameOf(share)}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {dialog}
    </div>,
    document.body,
  );
}
