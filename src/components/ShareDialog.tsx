import { Check, Clock, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import type { Setlist } from "@/lib/setlists";
import { looksLikeEmail, normalizeEmail, useInvite, useRemoveShare, useShares } from "@/lib/shares";

import { useAuth } from "./AuthProvider";
import { field, iconButton, primaryButton, secondaryButton } from "./ui";

/** Who a setlist is shared with: add a bandmate by email, or take someone off. */
export function ShareDialog({ setlist, onClose }: { setlist: Setlist; onClose: () => void }) {
  const { profile } = useAuth();
  const shares = useShares();
  const invite = useInvite();
  const remove = useRemoveShare();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const people = shares.data?.filter((s) => s.setlist_id === setlist.id) ?? [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = normalizeEmail(email);
    if (!looksLikeEmail(address)) return setProblem("Type the email your bandmate signs in with.");
    if (address === normalizeEmail(profile?.email ?? ""))
      return setProblem("That's your own email. Add a bandmate's.");
    if (people.some((s) => s.email === address))
      return setProblem(`${address} already has this setlist.`);
    setProblem(null);
    const ownerName = profile?.name ?? profile?.email?.split("@")[0] ?? "";
    const added = await invite
      .mutateAsync({ setlistId: setlist.id, email: address, ownerName })
      .then(
        () => true,
        () => false,
      );
    if (added) setEmail("");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const error = problem ?? invite.error?.message ?? remove.error?.message;

  return (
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
        <h2 id="share-title" className="text-lg font-bold">
          Share “{setlist.name}”
        </h2>
        <p className="mt-1 text-stone-500 dark:text-stone-400">
          Bandmates you add can open and play it on their own devices, but not change it. It shows
          up for them after they sign in with this email.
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
              }}
              placeholder="Bandmate's email"
              autoComplete="off"
              autoCapitalize="none"
              maxLength={320}
              aria-invalid={Boolean(problem)}
              autoFocus
            />
          </label>
          <button type="submit" className={primaryButton} disabled={invite.isPending}>
            {invite.isPending ? "Adding…" : "Add"}
          </button>
        </form>
        {error && <p className="mt-2 text-red-600 dark:text-red-400">{error}</p>}

        {people.length > 0 && (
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
                    onClick={() => remove.mutate({ share, leaving: false })}
                    className={iconButton}
                    aria-label={`Stop sharing with ${share.email}`}
                    title="Stop sharing"
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-6 flex justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
