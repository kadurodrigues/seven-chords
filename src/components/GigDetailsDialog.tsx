import { Mic, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { INTROS } from "@/lib/intro";

import { IntroIcon } from "./IntroBadge";
import { field, primaryButton, secondaryButton } from "./ui";

/**
 * One song at one gig (a setlist entry): who sings it, and which instrument starts
 * it alone. Both are for this setlist only, and everyone it's shared with sees them.
 */
export function GigDetailsDialog({
  title,
  singer,
  intro,
  onSave,
  onClose,
}: {
  /** The song's title, for the heading. */
  title: string;
  singer: string;
  intro: string;
  onSave: (details: { singer: string; intro: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(singer);
  const [startsWith, setStartsWith] = useState(intro);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({ singer: name.trim(), intro: startsWith });
    onClose();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chip = (active: boolean) =>
    `flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${
      active
        ? "bg-amber-500 text-stone-950"
        : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gig-details-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="gig-details-title" className="text-lg font-bold">
          “{title}” at this gig
        </h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          For this setlist only. Everyone with the setlist sees it.
        </p>

        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Singer
          </span>
          <span className="flex items-center gap-2">
            <Mic className="size-5 shrink-0 text-stone-500" aria-hidden />
            <input
              className={`${field} w-full`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ana"
              maxLength={100}
              autoFocus
            />
          </span>
        </label>

        <fieldset className="mt-4">
          <legend className="mb-1.5 text-sm font-semibold text-stone-600 dark:text-stone-300">
            Starts with
          </legend>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStartsWith("")}
              aria-pressed={startsWith === ""}
              className={chip(startsWith === "")}
            >
              <Users className="size-4" aria-hidden /> The whole band
            </button>
            {INTROS.map(({ id, short }) => (
              <button
                key={id}
                type="button"
                onClick={() => setStartsWith(id)}
                aria-pressed={startsWith === id}
                className={chip(startsWith === id)}
              >
                <IntroIcon intro={id} className="size-4" />
                {short}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-6 flex justify-end gap-2">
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
