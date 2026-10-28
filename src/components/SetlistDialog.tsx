import { Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { todayIso, useDeleteSetlist, useSaveSetlist, type Setlist } from "@/lib/setlists";

import { useConfirm } from "./ConfirmDialog";
import { dangerButton, field, primaryButton, secondaryButton } from "./ui";

/**
 * A setlist's gig name and date, over the page: a new one (which then opens), or
 * an existing one, which can also be deleted here.
 */
export function SetlistDialog({ setlist, onClose }: { setlist?: Setlist; onClose: () => void }) {
  const navigate = useNavigate();
  const save = useSaveSetlist();
  const destroy = useDeleteSetlist();
  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState(setlist?.name ?? "");
  const [date, setDate] = useState(setlist?.gig_date ?? todayIso());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await save
      .mutateAsync({ id: setlist?.id, fields: { name: name.trim(), gig_date: date } })
      .catch(() => null);
    if (!saved) return;
    // A new setlist opens, ready for its songs.
    if (setlist) onClose();
    else navigate(`/setlists/${saved.id}`);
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
    if (deleted) navigate("/?tab=setlists", { replace: true });
  };

  const error = save.error ?? destroy.error;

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
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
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
        {error && <p className="mt-3 text-red-600 dark:text-red-400">{error.message}</p>}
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
          <button type="submit" className={primaryButton} disabled={save.isPending}>
            {setlist
              ? save.isPending
                ? "Saving…"
                : "Save"
              : save.isPending
                ? "Creating…"
                : "Create setlist"}
          </button>
        </div>
      </form>
      {dialog}
    </div>
  );
}
