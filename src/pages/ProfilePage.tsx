import {
  ChevronRight,
  CircleCheck,
  KeyRound,
  MonitorSmartphone,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { HeaderBack } from "@/components/AppHeader";
import { useAuth } from "@/components/AuthProvider";
import { Avatar } from "@/components/Avatar";
import { useConfirm } from "@/components/ConfirmDialog";
import { PasswordDialog } from "@/components/PasswordDialog";
import { field, primaryButton } from "@/components/ui";
import { MAX_NAME, cleanName, fullName, useMyProfile, useSaveProfile } from "@/lib/profiles";

const labelText = "mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300";

/**
 * /profile: the first and last name bandmates see instead of your email, and how
 * you sign in: a password for devices without Google, and signing out elsewhere.
 */
export function ProfilePage() {
  const { user, profile, signOutOtherDevices } = useAuth();
  const { confirm, dialog } = useConfirm();
  const [settingPassword, setSettingPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const saved = useMyProfile(user?.id);
  const save = useSaveProfile(user?.id);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Filled in once the saved name arrives, without overwriting what's being typed.
  const loaded = saved.data;
  const [filled, setFilled] = useState(false);
  if (loaded && !filled) {
    setFilled(true);
    setFirstName(loaded.first_name);
    setLastName(loaded.last_name);
  }

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const signOutOthers = async () => {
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
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), 3000);
    return () => window.clearTimeout(timer);
  }, [done]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!cleanName(firstName)) return setProblem("Type your first name.");
    setProblem(null);
    const ok = await save.mutateAsync({ first_name: firstName, last_name: lastName }).then(
      () => true,
      () => false,
    );
    if (!ok) return;
    setFirstName(cleanName(firstName));
    setLastName(cleanName(lastName));
    setDone(true);
  };

  // Nothing to save until the name differs from what's saved.
  const changed =
    cleanName(firstName) !== (loaded?.first_name ?? "") ||
    cleanName(lastName) !== (loaded?.last_name ?? "");
  const preview = fullName({ first_name: firstName, last_name: lastName });
  // Without a profile row (offline with nothing saved, or before the migration).
  const unavailable = !saved.isPending && !loaded;
  const error = problem ?? save.error?.message;

  return (
    <main className="mx-auto max-w-md px-5 pt-6 pb-16">
      <HeaderBack to="/" label="Home" />
      <div className="flex items-center gap-4">
        <Avatar
          src={loaded?.avatar_url || profile?.avatarUrl}
          name={preview}
          className="size-16 text-2xl"
        />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{preview ?? "Your profile"}</h1>
          {profile?.email && (
            <p className="truncate text-stone-500 dark:text-stone-400">{profile.email}</p>
          )}
        </div>
      </div>

      <form onSubmit={submit} className="mt-8" aria-labelledby="profile-name">
        <h2 id="profile-name" className="text-sm font-semibold text-stone-500 dark:text-stone-400">
          Name
        </h2>
        <div className="mt-2 flex gap-3">
          <label className="block min-w-0 flex-1">
            <span className={labelText}>First name</span>
            <input
              className={field}
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                setProblem(null);
                setDone(false);
              }}
              maxLength={MAX_NAME}
              disabled={unavailable}
              required
            />
          </label>
          <label className="block min-w-0 flex-1">
            <span className={labelText}>Last name</span>
            <input
              className={field}
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                setDone(false);
              }}
              maxLength={MAX_NAME}
              disabled={unavailable}
            />
          </label>
        </div>
        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
          How bandmates see you when you share songs and setlists. Your email isn't shown.
        </p>
        {unavailable && (
          <p className="mt-3 text-stone-500 dark:text-stone-400">
            Your profile can't be loaded right now. Check your connection and try again.
          </p>
        )}
        {error && <p className="mt-3 text-red-600 dark:text-red-400">{error}</p>}
        <div className="mt-4 flex items-center gap-3">
          <button
            type="submit"
            className={primaryButton}
            disabled={save.isPending || unavailable || !changed}
          >
            {save.isPending ? "Saving…" : "Save"}
          </button>
          {done && (
            <p
              role="status"
              className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400"
            >
              <CircleCheck className="size-4" aria-hidden /> Saved
            </p>
          )}
        </div>
      </form>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400">Signing in</h2>
        <ul className="mt-2 divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
          <SettingRow
            icon={KeyRound}
            title="Set a password"
            detail="For devices where you'd rather not use Google. Same account, same songs."
            onClick={() => setSettingPassword(true)}
          />
          <SettingRow
            icon={MonitorSmartphone}
            title="Sign out of other devices"
            detail="E.g. one left signed in after a gig. This one stays signed in."
            onClick={() => void signOutOthers()}
          />
        </ul>
      </section>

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
    </main>
  );
}

function SettingRow({
  icon: Icon,
  title,
  detail,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-stone-50 dark:hover:bg-stone-900"
      >
        <Icon className="size-5 shrink-0 text-stone-500" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-stone-500 dark:text-stone-400">{detail}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-stone-400" aria-hidden />
      </button>
    </li>
  );
}
