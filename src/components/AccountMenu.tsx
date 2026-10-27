import { Cloud, CloudOff, LogOut, UserRound } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useTheme } from "@/hooks/useTheme";

import { useAuth, type Profile } from "./AuthProvider";

/** The avatar in the app header, opening the account menu: theme and sign out. */
export function AccountMenu() {
  const { profile, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account and settings for ${label}`}
        className="flex size-10 items-center justify-center rounded-full transition-shadow hover:ring-4 hover:ring-stone-200 aria-expanded:ring-4 aria-expanded:ring-amber-500/40 dark:hover:ring-stone-800"
      >
        <ProfileAvatar profile={profile} className="size-9" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-stone-200 bg-white p-2 shadow-xl dark:border-stone-700 dark:bg-stone-900"
        >
          <div className="flex items-center gap-3 px-3 py-2.5">
            <ProfileAvatar profile={profile} className="size-10" />
            <div className="min-w-0">
              {profile?.name && <p className="truncate font-semibold">{profile.name}</p>}
              {profile?.email && (
                <p className="truncate text-sm text-stone-500 dark:text-stone-400">
                  {profile.email}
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

          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <LogOut className="size-4 text-stone-500" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function ProfileAvatar({ profile, className }: { profile: Profile | null; className: string }) {
  if (profile?.avatarUrl)
    return (
      <img
        src={profile.avatarUrl}
        alt=""
        className={`${className} rounded-full object-cover`}
        referrerPolicy="no-referrer"
      />
    );
  return (
    <span
      className={`${className} flex items-center justify-center rounded-full bg-stone-200 text-stone-500 dark:bg-stone-800`}
    >
      <UserRound className="size-1/2" aria-hidden />
    </span>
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

/** Whether the browser thinks it's online, following changes. */
function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("online", onChange);
      window.addEventListener("offline", onChange);
      return () => {
        window.removeEventListener("online", onChange);
        window.removeEventListener("offline", onChange);
      };
    },
    () => navigator.onLine,
  );
}
