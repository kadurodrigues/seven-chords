import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { useAuth } from "@/components/AuthProvider";
import { PasswordInput } from "@/components/PasswordInput";
import { primaryButton } from "@/components/ui";

const MIN_PASSWORD = 8;

/** /set-password: where a password-reset link leads, already signed in. */
export function SetPassword() {
  const { setPassword } = useAuth();
  const navigate = useNavigate();
  const [password, setValue] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    const problem = await setPassword(password);
    setBusy(false);
    if (problem) setError(problem);
    else navigate("/", { replace: true });
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-10">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Choose a new password</h1>
          <p className="mt-1 text-stone-500 dark:text-stone-400">
            You'll use it with your email to sign in.
          </p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            New password
          </span>
          <PasswordInput
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            minLength={MIN_PASSWORD}
            required
            autoFocus
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
            Type it again
          </span>
          <PasswordInput
            autoComplete="new-password"
            value={again}
            onChange={(e) => {
              setAgain(e.target.value);
              setError(null);
            }}
            required
          />
        </label>
        {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
        <button type="submit" className={`${primaryButton} w-full py-3 text-lg`} disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </button>
      </form>
    </main>
  );
}
