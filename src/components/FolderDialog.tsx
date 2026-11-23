import { useEffect, useState, type FormEvent } from "react";

import { folderNameProblem, type Folder } from "@/lib/folders";

import { field, primaryButton, secondaryButton } from "./ui";

/** Names a new folder, or renames one. Resolves the save through `onSave`. */
export function FolderDialog({
  folder,
  folders,
  onSave,
  onClose,
}: {
  /** The folder being renamed; none for a new one. */
  folder?: Folder;
  /** Every folder, so a name can't be used twice. */
  folders: Folder[];
  onSave: (name: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(folder?.name ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const why = folderNameProblem(name, folders, folder?.id);
    if (why) return setProblem(why);
    setSaving(true);
    const saved = await onSave(name.trim()).then(
      () => true,
      (e: unknown) => {
        setProblem(e instanceof Error ? e.message : "Couldn't save the folder.");
        return false;
      },
    );
    setSaving(false);
    if (saved) onClose();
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
        aria-labelledby="folder-title"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="folder-title" className="text-lg font-bold">
          {folder ? "Rename folder" : "New folder"}
        </h2>
        {!folder && (
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Only you see your folders. Add songs from a song's ⋯ → Folders…
          </p>
        )}
        <input
          className={`${field} mt-4 w-full`}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
          placeholder="e.g. Worship"
          maxLength={60}
          aria-label="Folder name"
          autoFocus
        />
        {problem && (
          <p className="mt-2 text-red-600 dark:text-red-400" role="alert">
            {problem}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : folder ? "Rename" : "Create folder"}
          </button>
        </div>
      </form>
    </div>
  );
}
