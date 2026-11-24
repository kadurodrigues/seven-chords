import {
  Clock,
  Cloud,
  CloudOff,
  KeyRound,
  LogOut,
  MonitorSmartphone,
  UserRoundPen,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { createPortal } from "react-dom";

import { useOnline } from "@/hooks/useOnline";
import { useTheme } from "@/hooks/useTheme";
import { useBandmates } from "@/lib/bandmates";

import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { useConfirm } from "./ConfirmDialog";
import { PasswordInput } from "./PasswordInput";
import { primaryButton, secondaryButton } from "./ui";

/**
 * The avatar in the app header, opening the account menu: your profile, theme, the
 * password for signing in without Google, and signing out (here, or everywhere else).
 * A dot on the avatar asks for a name until one is set, and shows bandmate requests.
 */
export function AccountMenu() {
  const { user, profile, borrowedUntil, signOut, signOutOtherDevices } = useAuth();
  const requests = useBandmates(user?.id).incoming.length;
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const signOutOthers = async () => {
    setOpen(false);
    const confirmed = await confirm({
      title: "Sign out of other devices?",
      message:
        "Every other phone, tablet and computer signed in to Seven Chords is signed out within the hour. This one stays signed in.",
      confirmLabel: "Sign out others",
    });
    if (!confirmed) return;
    const error = await signOutOtherDevices();
    setNotice(
      error ? `Couldn't sign out other devices: ${error}` : "Other devices are signed out.",
    );
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = profile?.name ?? profile?.email ?? "you";

  return (
    <>
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Account and settings for ${label}`}
          className="relative flex size-10 items-center justify-center rounded-full transition-shadow hover:ring-4 hover:ring-stone-200 aria-expanded:ring-4 aria-expanded:ring-amber-500/40 dark:hover:ring-stone-800"
        >
          <Avatar src={profile?.avatarUrl} name={profile?.name} className="size-9 text-sm" />
          {(profile?.needsName || requests > 0) && (
            <span className="absolute top-0 right-0 size-3 rounded-full bg-amber-500 ring-2 ring-white dark:ring-stone-950" />
          )}
        </button>

        {open && (
          <div
            role="menu"
            aria-label="Account"
            className="absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-stone-200 bg-white p-2 shadow-xl dark:border-stone-700 dark:bg-stone-900"
          >
            <div className="flex items-center gap-3 px-3 py-2.5">
              <Avatar src={profile?.avatarUrl} name={profile?.name} className="size-10 text-base" />
              <div className="min-w-0">
                {profile?.name && <p className="truncate font-semibold">{profile.name}</p>}
                {profile?.email && (
                  <p className="truncate text-sm text-stone-500 dark:text-stone-400">
                    {profile.email}
                  </p>
                )}
                {borrowedUntil && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Clock className="size-3.5" aria-hidden /> Signed in here until{" "}
                    {new Date(borrowedUntil).toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                )}
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  {online ? (
                    <>
                      <Cloud className="size-3.5" aria-hidden /> Synced
                    </>
                  ) : (
                    <>
                      <CloudOff className="size-3.5" aria-hidden /> Offline, using saved songs
                    </>
                  )}
                </p>
              </div>
            </div>

            <MenuItem
              icon={UserRoundPen}
              onClick={() => {
                setOpen(false);
                navigate("/profile");
              }}
              highlight={profile?.needsName}
            >
              {profile?.needsName ? "Add your name…" : "Profile"}
            </MenuItem>
            <MenuItem
              icon={UsersRound}
              onClick={() => {
                setOpen(false);
                navigate("/bandmates");
              }}
              highlight={requests > 0}
            >
              {requests > 0
                ? `Bandmates · ${requests} ${requests === 1 ? "request" : "requests"}`
                : "Bandmates"}
            </MenuItem>

            <Separator />

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={theme === "dark"}
              onClick={toggle}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              Dark mode
              <Switch on={theme === "dark"} />
            </button>

            <Separator />

            <MenuItem
              icon={KeyRound}
              onClick={() => {
                setOpen(false);
                setSettingPassword(true);
              }}
            >
              Set a password…
            </MenuItem>
            <MenuItem icon={MonitorSmartphone} onClick={() => void signOutOthers()}>
              Sign out of other devices
            </MenuItem>
            <MenuItem
              icon={LogOut}
              onClick={() => {
                // Home first, so signing back in starts there rather than on this page.
                // (Being signed out any other way still returns to where you were.)
                navigate("/", { replace: true });
                void signOut();
              }}
            >
              Sign out
            </MenuItem>
          </div>
        )}
      </div>
      {/* Outside the header: its backdrop blur would pin fixed layers inside it. */}
      {createPortal(
        <>
          {settingPassword && (
            <PasswordDialog
              email={profile?.email ?? null}
              onDone={(message) => {
                setSettingPassword(false);
                if (message) setNotice(message);
              }}
            />
          )}
          {dialog}
          {notice && (
            <p
              role="status"
              className="fixed inset-x-4 bottom-6 z-[70] mx-auto w-fit max-w-sm rounded-full bg-stone-900 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-xl dark:bg-stone-100 dark:text-stone-900"
            >
              {notice}
            </p>
          )}
        </>,
        document.body,
      )}
    </>
  );
}

function MenuItem({
  icon: Icon,
  onClick,
  highlight,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  /** Something to do: in amber. */
  highlight?: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-stone-100 dark:hover:bg-stone-800 ${
        highlight ? "font-semibold text-amber-700 dark:text-amber-400" : ""
      }`}
    >
      <Icon className={`size-4 ${highlight ? "" : "text-stone-500"}`} aria-hidden />
      {children}
    </button>
  );
}

/** Sets the password used on the sign-in page instead of Google. */
function PasswordDialog({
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

function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`relative h-6 w-10 rounded-full transition-colors ${
        on ? "bg-amber-500" : "bg-stone-300 dark:bg-stone-700"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform ${
          on ? "translate-x-4" : ""
        }`}
      />
    </span>
  );
}

function Separator() {
  return <div className="mx-2 my-1.5 h-px bg-stone-200 dark:bg-stone-800" />;
}
