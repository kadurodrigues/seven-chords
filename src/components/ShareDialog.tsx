import { createPortal } from "react-dom";
import { Check, CircleCheck, Clock, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import type { Setlist } from "@/lib/setlists";
import { looksLikeEmail, normalizeEmail, useInvite, useRemoveShare, useShares } from "@/lib/shares";
import { useInviteToSong, useSongShares } from "@/lib/songShares";
import type { Song } from "@/lib/songs";

import { useAuth } from "./AuthProvider";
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

interface Person {
  id: string;
  email: string;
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
  const { profile } = useAuth();
  const { confirm, dialog } = useConfirm();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  /** The email just shared with, confirmed under the field until the next one is typed. */
  const [sharedWith, setSharedWith] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = normalizeEmail(email);
    if (!looksLikeEmail(address)) return setProblem("Type the email your bandmate signs in with.");
    if (address === normalizeEmail(profile?.email ?? ""))
      return setProblem("That's your own email. Use a bandmate's.");
    if (people.some((s) => s.email === address))
      return setProblem(`${address} already has this ${noun}.`);
    setProblem(null);
    const ownerName = profile?.name ?? profile?.email?.split("@")[0] ?? "";
    const added = await invite(address, ownerName).then(
      () => true,
      () => false,
    );
    if (!added) return;
    setEmail("");
    setSharedWith(address);
  };

  const stopSharing = async (share: P) => {
    const confirmed = await confirm({
      title: `Stop sharing with ${share.email}?`,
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
        <p className="mt-1 text-stone-500 dark:text-stone-400">
          {intro} It shows up for them after they sign in with this email.
        </p>

        <form onSubmit={submit} className="mt-4 flex gap-2">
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
              placeholder="Bandmate's email"
              autoComplete="off"
              autoCapitalize="none"
              maxLength={320}
              aria-invalid={Boolean(problem)}
              autoFocus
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

        {remove && people.length > 0 && (
          <section className="mt-5">
            <h3 className="text-sm font-semibold text-stone-500 dark:text-stone-400">
              Shared with
            </h3>
            <ul className="mt-1">
              {people.map((share) => (
                <li key={share.id} className="-mr-2 flex items-center gap-3 py-1">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{share.email}</span>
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
                    aria-label={`Remove ${share.email}`}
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
