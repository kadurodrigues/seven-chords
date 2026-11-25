import { Check, Trash2, UsersRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { personName, useBandmates, useRefreshAfterShare } from "@/lib/bandmates";
import { todayIso, useDeleteSetlist, useSaveSetlist, type Setlist } from "@/lib/setlists";
import { useInvite } from "@/lib/shares";

import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { useConfirm } from "./ConfirmDialog";
import { dangerButton, field, primaryButton, secondaryButton } from "./ui";

/**
 * A setlist's gig name, date and notes, over the page: a new one (which then opens,
 * after inviting the bandmates picked), or an existing one, which can
 * also be deleted here.
 */
export function SetlistDialog({ setlist, onClose }: { setlist?: Setlist; onClose: () => void }) {
  const navigate = useNavigate();
  const save = useSaveSetlist();
  const destroy = useDeleteSetlist();
  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState(setlist?.name ?? "");
  const [date, setDate] = useState(setlist?.gig_date ?? todayIso());
  const [notes, setNotes] = useState(setlist?.notes ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const invite = useInvite();
  const { user, profile } = useAuth();
  const { bandmates } = useBandmates(user?.id);
  const refresh = useRefreshAfterShare();
  /** Bandmates picked to invite, by id. */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Bandmates can be added while creating, for a gig that's today or ahead (a past
  // one can't be shared). An existing setlist has its own Share button.
  const canInvite = !setlist && date >= todayIso();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);

    const saved = await save
      .mutateAsync({
        id: setlist?.id,
        fields: { name: name.trim(), gig_date: date, notes: notes.trim() },
      })
      .catch(() => null);
    if (!saved) return;
    if (setlist) return onClose();

    // A new setlist opens, ready for its songs, once it's shared with the bandmates.
    const ownerName = profile?.name ?? profile?.email?.split("@")[0] ?? "";
    const failed: string[] = [];
    const chosen = canInvite ? bandmates.filter((b) => picked.has(b.id)) : [];
    for (const bandmate of chosen) {
      await invite
        .mutateAsync({ setlistId: saved.id, bandmateId: bandmate.id, ownerName })
        .catch(() => failed.push(`${personName(bandmate)} couldn't be invited.`));
    }
    if (chosen.length) refresh();
    navigate(`/setlists/${saved.id}`, { state: failed.length ? { shareProblems: failed } : null });
  };

  const deleteSetlist = async () => {
    if (!setlist) return;
    const confirmed = await confirm({
      title: `Delete “${setlist.name}”?`,
      message: "The setlist is removed. Its songs stay in your library.",
      confirmLabel: "Delete setlist",
      destructive: true,
    });
    if (!confirmed) return;
    const deleted = await destroy.mutateAsync(setlist.id).then(
      () => true,
      () => false,
    );
    if (deleted) navigate("/", { replace: true });
  };

  const error = problem ?? (save.error ?? destroy.error)?.message;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !dialog && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="setlist-details-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="setlist-details-title" className="text-lg font-bold">
          {setlist ? "Edit setlist" : "New setlist"}
        </h2>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Gig name
          </span>
          <input
            className={`${field} w-full`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Friday at Blue Note"
            required
            maxLength={200}
            autoFocus
          />
        </label>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Date
          </span>
          <input
            className={`${field} w-full`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Notes <span className="font-normal text-stone-400">(optional)</span>
          </span>
          <textarea
            className={`${field} min-h-20 w-full py-2`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Soundcheck 6pm, bring a capo"
            maxLength={2000}
            rows={3}
          />
          <span className="mt-1 block text-xs text-stone-500 dark:text-stone-400">
            Everyone on the gig can read these.
          </span>
        </label>
        {canInvite && bandmates.length > 0 && (
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-sm font-semibold text-stone-600 dark:text-stone-300">
              Invite bandmates <span className="font-normal text-stone-400">(optional)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {bandmates.map((bandmate) => {
                const on = picked.has(bandmate.id);
                return (
                  <button
                    key={bandmate.id}
                    type="button"
                    onClick={() => toggle(bandmate.id)}
                    aria-pressed={on}
                    className={`flex h-10 items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-semibold transition-colors ${
                      on
                        ? "bg-amber-500 text-stone-950"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                    }`}
                  >
                    {on ? (
                      <span className="flex size-8 items-center justify-center rounded-full bg-white/40">
                        <Check className="size-4" aria-hidden />
                      </span>
                    ) : (
                      <Avatar
                        src={bandmate.avatar_url}
                        name={personName(bandmate)}
                        className="size-8 text-xs"
                      />
                    )}
                    {personName(bandmate)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        {canInvite && bandmates.length === 0 && (
          <p className="mt-4 flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400">
            <UsersRound className="size-4 shrink-0" aria-hidden />
            <span>
              Gigs are shared with bandmates.{" "}
              <Link
                to="/bandmates"
                className="font-semibold text-amber-700 underline-offset-2 hover:underline dark:text-amber-400"
              >
                Add bandmates
              </Link>{" "}
              to invite them.
            </span>
          </p>
        )}
        {error && (
          <p className="mt-3 text-red-600 dark:text-red-400" role="alert">
            {error}
          </p>
        )}
        <div className="mt-6 flex items-center gap-2">
          {setlist && (
            <button
              type="button"
              onClick={deleteSetlist}
              className={`${dangerButton} -ml-3`}
              disabled={destroy.isPending}
            >
              <Trash2 className="size-4" aria-hidden /> Delete
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            className={primaryButton}
            disabled={save.isPending || invite.isPending}
          >
            {setlist
              ? save.isPending
                ? "Saving…"
                : "Save"
              : save.isPending || invite.isPending
                ? "Creating…"
                : "Create setlist"}
          </button>
        </div>
      </form>
      {dialog}
    </div>
  );
}
