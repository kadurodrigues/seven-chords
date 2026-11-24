import { CircleCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { HeaderBack } from "@/components/AppHeader";
import { useAuth } from "@/components/AuthProvider";
import { Avatar } from "@/components/Avatar";
import { field, primaryButton } from "@/components/ui";
import { MAX_NAME, cleanName, fullName, useMyProfile, useSaveProfile } from "@/lib/profiles";

const labelText = "mb-1.5 block text-sm font-semibold text-stone-600 dark:text-stone-300";

/** /profile: the first and last name bandmates see instead of your email. */
export function ProfilePage() {
  const { user, profile } = useAuth();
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

      <form onSubmit={submit} className="mt-8 space-y-4">
        <p className="text-stone-600 dark:text-stone-300">
          Your name is how bandmates see you when you share songs and setlists with them. Your email
          isn't shown.
        </p>
        <div className="flex gap-3">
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
        {unavailable && (
          <p className="text-stone-500 dark:text-stone-400">
            Your profile can't be loaded right now. Check your connection and try again.
          </p>
        )}
        {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className={primaryButton}
            disabled={save.isPending || unavailable}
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
    </main>
  );
}
