import type { User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { borrowedUntil, endBorrowed, isBorrowed, startBorrowed } from "@/lib/borrowedDevice";
import { supabase } from "@/lib/supabase";

export type AuthStatus = "loading" | "signed-out" | "signed-in";

export interface Profile {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
}

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  profile: Profile | null;
  /** Why the last sign-in failed, as reported by the redirect back from Google. */
  error: string | null;
  /** When a sign-in on someone else's device ends; null on your own devices. */
  borrowedUntil: number | null;
  /** Leaves for Google, then returns to `returnTo` signed in. */
  signInWithGoogle: (returnTo?: string) => Promise<void>;
  /**
   * Signs in with the password set from the account menu. `borrowed` keeps the
   * session (and the songs) in this tab only. Resolves to an error message, or null.
   */
  signInWithPassword: (
    email: string,
    password: string,
    borrowed: boolean,
  ) => Promise<string | null>;
  /** Adds or changes the password for signing in without Google. */
  setPassword: (password: string) => Promise<string | null>;
  /** Signs out this device only; other devices stay signed in. */
  signOut: () => Promise<void>;
  /** Ends every other device's sign-in, e.g. one left signed in after a gig. */
  signOutOtherDevices: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OAUTH_PARAMS = ["code", "error", "error_code", "error_description", "state"];

function profileOf(user: User): Profile {
  const meta = user.user_metadata as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
  const avatar = text(meta["avatar_url"]) ?? text(meta["picture"]);
  return {
    name: text(meta["full_name"]) ?? text(meta["name"]),
    email: user.email ?? null,
    avatarUrl: avatar?.startsWith("https://") ? avatar : null,
  };
}

// Read at load, before the client strips the redirect's parameters from the URL.
const redirectError = (() => {
  const params = new URL(window.location.href).searchParams;
  return params.get("error_description") ?? params.get("error");
})();

/** Once the code has been exchanged, the OAuth parameters don't belong in the address bar. */
function clearAuthParamsFromUrl() {
  const url = new URL(window.location.href);
  if (!OAUTH_PARAMS.some((key) => url.searchParams.has(key))) return;
  for (const key of OAUTH_PARAMS) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url.toString());
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(redirectError);
  const [until, setUntil] = useState(() => (isBorrowed() ? borrowedUntil() : null));

  useEffect(() => {
    // Fires once with the stored session (after exchanging a returning ?code=), then on
    // every sign-in, sign-out and token refresh, including from other tabs.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setStatus(session ? "signed-in" : "signed-out");
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") clearAuthParamsFromUrl();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // A borrowed sign-in ends on time even if the page stays open.
  useEffect(() => {
    if (until === null || status !== "signed-in") return;
    const end = () => {
      void supabase.auth.signOut({ scope: "local" }).finally(() => {
        endBorrowed();
        setUntil(null);
      });
    };
    const timer = window.setTimeout(end, Math.max(0, until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [until, status]);

  const signInWithGoogle = useCallback(async (returnTo = "/") => {
    setError(null);
    endBorrowed();
    setUntil(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      // Back to the page sign-in started from, on whichever host this is (localhost,
      // the local network address, or Vercel).
      options: { redirectTo: `${window.location.origin}${returnTo}` },
    });
    if (error) setError(error.message);
  }, []);

  const signInWithPassword = useCallback(
    async (email: string, password: string, borrowed: boolean) => {
      setError(null);
      if (borrowed) startBorrowed();
      else endBorrowed();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        endBorrowed();
        return error.message === "Invalid login credentials"
          ? "That email and password don't match. Set a password from the account menu on a device where you're signed in with Google."
          : error.message;
      }
      setUntil(borrowed ? borrowedUntil() : null);
      return null;
    },
    [],
  );

  const setPassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return error?.message ?? null;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setError(error.message);
    endBorrowed();
    setUntil(null);
  }, []);

  const signOutOtherDevices = useCallback(async () => {
    const { error } = await supabase.auth.signOut({ scope: "others" });
    return error?.message ?? null;
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      profile: user ? profileOf(user) : null,
      error,
      borrowedUntil: until,
      signInWithGoogle,
      signInWithPassword,
      setPassword,
      signOut,
      signOutOtherDevices,
    }),
    [
      status,
      user,
      error,
      until,
      signInWithGoogle,
      signInWithPassword,
      setPassword,
      signOut,
      signOutOtherDevices,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
