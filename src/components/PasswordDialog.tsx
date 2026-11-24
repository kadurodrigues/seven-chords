import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "./AuthProvider";
import { PasswordInput } from "./PasswordInput";
import { primaryButton, secondaryButton } from "./ui";

/** Sets the password used on the sign-in page instead of Google. */
export function PasswordDialog({
  email,
  onDone,
}: {
  email: string | null;
  /** With a message to show once it's saved, or null when cancelled. */
  onDone: (message: string | null) => void;
}) {
  const { setPassword } = useAuth();
  const [password, setValue] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onDone(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== again) return setError("The two passwords are different.");
    setBusy(true);
    const failed = await setPassword(password);
    setBusy(false);
    if (failed) return setError(failed);
    onDone("Password saved. Use it with your email on the sign-in page.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={(e) => e.target === e.currentTarget && onDone(null)}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-title"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900"
      >
        <h2 id="password-title" className="text-lg font-bold">
          Set a password
        </h2>
        <p className="mt-2 text-stone-600 dark:text-stone-300">
          Sign in with {email ?? "your email"} and this password on devices where you'd rather not
          use your Google account. It's the same account and the same songs.
        </p>
        {/* Lets password managers save it under the right email. */}
        <input type="email" value={email ?? ""} autoComplete="username" readOnly hidden />
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            New password
          </span>
          <PasswordInput
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(e) => setValue(e.target.value)}
            required
            autoFocus
          />
          <span className="mt-1 block text-sm text-stone-500 dark:text-stone-400">
            At least 8 characters.
          </span>
        </label>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Type it again
          </span>
          <PasswordInput
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            required
          />
        </label>
        {error && <p className="mt-3 text-red-600 dark:text-red-400">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => onDone(null)} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </div>
      </form>
    </div>
  );
}
