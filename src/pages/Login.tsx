import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";

import { useAuth } from "@/components/AuthProvider";
import { PasswordInput } from "@/components/PasswordInput";
import { field, primaryButton } from "@/components/ui";
import { BORROWED_HOURS } from "@/lib/borrowedDevice";

export function Login() {
  const { status, error, signInWithGoogle } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  if (status === "loading") return null;
  if (status === "signed-in") return <Navigate to={from} replace />;

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex items-center justify-center gap-3">
          <img src="/favicon.svg" alt="" className="size-12" />
          <h1 className="text-3xl font-bold">Seven Chords</h1>
        </div>
        <button
          type="button"
          onClick={() => void signInWithGoogle(from)}
          className="flex w-full items-center justify-center gap-3 rounded-lg border border-stone-300 bg-white py-3 text-lg font-semibold text-stone-800 shadow-sm hover:bg-stone-50 dark:border-stone-700"
        >
          <GoogleLogo />
          Continue with Google
        </button>
        {error && (
          <p className="mt-4 text-center text-red-600 dark:text-red-400">
            Sign-in didn't complete: {error}
          </p>
        )}

        <div className="my-8 flex items-center gap-3 text-sm text-stone-500 dark:text-stone-400">
          <span className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
          or with your Seven Chords password
          <span className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
        </div>
        <PasswordForm />
      </div>
    </main>
  );
}

/**
 * Email and password, for devices where you'd rather not sign in to Google: a
 * forgotten Google sign-in leaves your whole Google account open, this one only
 * your songs. Borrowed devices are the reason, so "This isn't my device" is offered
 * right here.
 */
function PasswordForm() {
  const { signInWithPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [borrowed, setBorrowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(await signInWithPassword(email.trim(), password, borrowed));
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
          Email
        </span>
        <input
          className={`${field} w-full`}
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300">
          Password
        </span>
        <PasswordInput
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg py-1">
        <input
          type="checkbox"
          checked={borrowed}
          onChange={(e) => setBorrowed(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-amber-500"
        />
        <span>
          <span className="block font-semibold">This isn't my device</span>
          <span className="block text-sm text-stone-500 dark:text-stone-400">
            You're signed out when the browser closes, or after {BORROWED_HOURS} hours, and your
            songs aren't kept on it.
          </span>
        </span>
      </label>
      {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" className={`${primaryButton} w-full py-3 text-lg`} disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-6" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
