import {
  Clock,
  Cloud,
  CloudOff,
  LogOut,
  UserRoundPen,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { useOnline } from "@/hooks/useOnline";
import { useTheme } from "@/hooks/useTheme";
import { useBandmates } from "@/lib/bandmates";

import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";

/**
 * The avatar in the app header, opening the account menu: your profile (where the
 * password and signing out other devices are), bandmates, theme, and signing out.
 * A dot on the avatar asks for a name until one is set. (Requests and invitations are
 * in the notifications bell beside it.)
 */
export function AccountMenu() {
  const { user, profile, borrowedUntil, signOut } = useAuth();
  const requests = useBandmates(user?.id).incoming.length;
  const navigate = useNavigate();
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
          {profile?.needsName && (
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
