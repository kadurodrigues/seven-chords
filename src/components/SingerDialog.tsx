import { Mic } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { field, primaryButton, secondaryButton } from "./ui";

/** Who sings one song at one gig (a setlist entry). Empty clears it. */
export function SingerDialog({
  title,
  singer,
  onSave,
  onClose,
}: {
  /** The song's title, for the heading. */
  title: string;
  singer: string;
  onSave: (singer: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(singer);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(name.trim());
    onClose();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="singer-title"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="singer-title" className="text-lg font-bold">
          Who sings “{title}”?
        </h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          For this gig only. Everyone with the setlist sees it.
        </p>
        <label className="mt-4 flex items-center gap-2">
          <Mic className="size-5 shrink-0 text-stone-500" aria-hidden />
          <span className="sr-only">Singer</span>
          <input
            className={`${field} w-full`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ana"
            maxLength={100}
            autoFocus
          />
        </label>
        <div className="mt-6 flex items-center gap-2">
          {singer && (
            <button
              type="button"
              onClick={() => {
                onSave("");
                onClose();
              }}
              className={`${secondaryButton} -ml-3`}
            >
              Clear
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
