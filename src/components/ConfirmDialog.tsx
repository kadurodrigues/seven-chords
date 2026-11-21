import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { secondaryButton } from "./ui";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  /** Names the action, e.g. "Delete song", rather than a bare "OK". */
  confirmLabel: string;
  /** Destructive actions get a red button. */
  destructive?: boolean;
}

/**
 * The app's replacement for window.confirm: `await confirm({...})` resolves true
 * when the action is confirmed and false when it's cancelled. Render `dialog`
 * somewhere in the component.
 */
export function useConfirm() {
  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (confirmed: boolean) => void }) | null
  >(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );

  const settle = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  const dialog = pending && <ConfirmDialog {...pending} onSettle={settle} />;
  return { confirm, dialog };
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  destructive = false,
  onSettle,
}: ConfirmOptions & { onSettle: (confirmed: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Cancel has focus first, so a stray Enter never deletes anything.
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onSettle(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSettle]);

  // At the page root: opened from the song toolbar, whose blur would otherwise make
  // it a box for "fixed" and clip the dialog to the toolbar.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onSettle(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="confirm-title" className="text-lg font-bold">
          {title}
        </h2>
        <p id="confirm-message" className="mt-2 text-stone-600 dark:text-stone-300">
          {message}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onSettle(false)}
            className={secondaryButton}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSettle(true)}
            className={`inline-flex items-center justify-center rounded-lg px-4 py-2.5 font-semibold ${
              destructive
                ? "bg-red-600 text-white hover:bg-red-500"
                : "bg-amber-500 text-stone-950 hover:bg-amber-400"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
