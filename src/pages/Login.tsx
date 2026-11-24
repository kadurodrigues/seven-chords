import { MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";

import { useAuth } from "@/components/AuthProvider";
import { PasswordInput } from "@/components/PasswordInput";
import { field, primaryButton, secondaryButton } from "@/components/ui";
import { BORROWED_HOURS } from "@/lib/borrowedDevice";
import { MAX_NAME } from "@/lib/profiles";

type Mode = "sign-in" | "sign-up" | "reset";

/** What was emailed, for the "Check your email" screen. */
type Sent = { kind: "confirm" | "reset"; email: string };

export function Login() {
  const { status, error, signInWithGoogle } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  // /login?mode=sign-up opens straight on "Create an account", for a link sent to a bandmate.
  const [mode, setMode] = useState<Mode>(params.get("mode") === "sign-up" ? "sign-up" : "sign-in");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);

  if (status === "loading") return null;
  if (status === "signed-in") return <Navigate to={from} replace />;

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex items-center justify-center gap-3">
          <img src="/favicon.svg" alt="" className="size-12" />
          <h1 className="text-3xl font-bold">Seven Chords</h1>
        </div>

        {sent ? (
          <CheckEmail
            sent={sent}
            onBack={() => {
              setSent(null);
              setMode("sign-in");
            }}
          />
        ) : (
          <>
            {mode !== "reset" && (
              <>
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
                  or with your email
                  <span className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
                </div>
              </>
            )}
            {mode === "sign-in" && (
              <SignInForm email={email} onEmailChange={setEmail} onModeChange={setMode} />
            )}
            {mode === "sign-up" && (
              <SignUpForm
                email={email}
                onEmailChange={setEmail}
                onModeChange={setMode}
                onSent={setSent}
              />
            )}
            {mode === "reset" && (
              <ResetForm
                email={email}
                onEmailChange={setEmail}
                onModeChange={setMode}
                onSent={setSent}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}

const labelStyle = "text-sm font-semibold text-stone-600 dark:text-stone-300";
const labelText = `mb-1.5 block ${labelStyle}`;
const linkButton =
  "font-semibold text-amber-700 underline-offset-2 hover:underline dark:text-amber-400";

function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className={labelText}>Email</span>
      <input
        className={`${field} w-full`}
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </label>
  );
}

interface FormProps {
  email: string;
  onEmailChange: (email: string) => void;
  onModeChange: (mode: Mode) => void;
}

/**
 * Email and password. Also for devices where you'd rather not sign in to Google:
 * a forgotten Google sign-in leaves your whole Google account open, this one only
 * your songs. Borrowed devices are the reason, so "This isn't my device" is here.
 */
function SignInForm({ email, onEmailChange, onModeChange }: FormProps) {
  const { signInWithPassword } = useAuth();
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
      <EmailField value={email} onChange={onEmailChange} />
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <label htmlFor="sign-in-password" className={labelStyle}>
            Password
          </label>
          <button
            type="button"
            onClick={() => onModeChange("reset")}
            className={`${linkButton} text-sm`}
          >
            Forgot password?
          </button>
        </div>
        <PasswordInput
          id="sign-in-password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>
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
      <p className="pt-2 text-center text-stone-600 dark:text-stone-300">
        New here?{" "}
        <button type="button" onClick={() => onModeChange("sign-up")} className={linkButton}>
          Create an account
        </button>
      </p>
    </form>
  );
}

const MIN_PASSWORD = 8;

/** A new account with a password, and the name bandmates see instead of the email. */
function SignUpForm({
  email,
  onEmailChange,
  onModeChange,
  onSent,
}: FormProps & { onSent: (sent: Sent) => void }) {
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!firstName.trim()) return setError("Type your first name, so bandmates know it's you.");
    if (password.length < MIN_PASSWORD)
      return setError(`Use at least ${MIN_PASSWORD} characters for the password.`);
    setBusy(true);
    setError(null);
    const address = email.trim();
    const result = await signUp(address, password, {
      first_name: firstName,
      last_name: lastName,
    });
    setBusy(false);
    if (result === "sent") onSent({ kind: "confirm", email: address });
    else setError(result);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Create an account</h2>
        <p className="mt-1 text-stone-500 dark:text-stone-400">
          Use the email a bandmate shared a setlist with.
        </p>
      </div>
      <div className="flex gap-3">
        <label className="block min-w-0 flex-1">
          <span className={labelText}>First name</span>
          <input
            className={field}
            autoComplete="given-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            maxLength={MAX_NAME}
            required
          />
        </label>
        <label className="block min-w-0 flex-1">
          <span className={labelText}>Last name</span>
          <input
            className={field}
            autoComplete="family-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            maxLength={MAX_NAME}
          />
        </label>
      </div>
      <EmailField value={email} onChange={onEmailChange} />
      <label className="block">
        <span className={labelText}>Choose a password</span>
        <PasswordInput
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={MIN_PASSWORD}
          required
        />
        <span className="mt-1.5 block text-sm text-stone-500 dark:text-stone-400">
          At least {MIN_PASSWORD} characters.
        </span>
      </label>
      {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" className={`${primaryButton} w-full py-3 text-lg`} disabled={busy}>
        {busy ? "Creating…" : "Create account"}
      </button>
      <p className="pt-2 text-center text-stone-600 dark:text-stone-300">
        Already have an account?{" "}
        <button type="button" onClick={() => onModeChange("sign-in")} className={linkButton}>
          Sign in
        </button>
      </p>
    </form>
  );
}

/** Emails a link to choose a new password. */
function ResetForm({
  email,
  onEmailChange,
  onModeChange,
  onSent,
}: FormProps & { onSent: (sent: Sent) => void }) {
  const { sendPasswordReset } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const address = email.trim();
    const problem = await sendPasswordReset(address);
    setBusy(false);
    if (problem) setError(problem);
    else onSent({ kind: "reset", email: address });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Reset your password</h2>
        <p className="mt-1 text-stone-500 dark:text-stone-400">
          We'll email you a link to choose a new one.
        </p>
      </div>
      <EmailField value={email} onChange={onEmailChange} />
      {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" className={`${primaryButton} w-full py-3 text-lg`} disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="pt-2 text-center">
        <button type="button" onClick={() => onModeChange("sign-in")} className={linkButton}>
          Back to sign in
        </button>
      </p>
    </form>
  );
}

/** After sign-up or a reset request: the email is on its way. */
function CheckEmail({ sent, onBack }: { sent: Sent; onBack: () => void }) {
  const { resendConfirmation, sendPasswordReset } = useAuth();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const again = async () => {
    setBusy(true);
    const problem =
      sent.kind === "confirm"
        ? await resendConfirmation(sent.email)
        : await sendPasswordReset(sent.email);
    setBusy(false);
    setStatus(problem ?? "Sent again.");
  };

  return (
    <section className="text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <MailCheck className="size-7" aria-hidden />
      </span>
      <h2 className="mt-4 text-xl font-bold">Check your email</h2>
      <p className="mt-2 text-stone-600 dark:text-stone-300">
        We sent a link to <strong className="break-all">{sent.email}</strong>.{" "}
        {sent.kind === "confirm"
          ? "Open it to finish creating your account."
          : "Open it to choose a new password."}
      </p>
      <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
        It can take a minute. If it isn't there, check Junk or Spam.
      </p>
      <div className="mt-6 flex flex-col items-center gap-3">
        <button type="button" onClick={again} className={secondaryButton} disabled={busy}>
          {busy ? "Sending…" : "Send it again"}
        </button>
        {status && (
          <p role="status" className="text-sm text-stone-600 dark:text-stone-300">
            {status}
          </p>
        )}
        <button type="button" onClick={onBack} className={linkButton}>
          Back to sign in
        </button>
      </div>
    </section>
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
