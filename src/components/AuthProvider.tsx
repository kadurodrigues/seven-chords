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
  /** Leaves for Google, then returns to `returnTo` signed in. */
  signInWithGoogle: (returnTo?: string) => Promise<void>;
  /** Signs out this device only; other devices stay signed in. */
  signOut: () => Promise<void>;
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

  const signInWithGoogle = useCallback(async (returnTo = "/") => {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      // Back to the page sign-in started from, on whichever host this is (localhost,
      // the local network address, or Vercel).
      options: { redirectTo: `${window.location.origin}${returnTo}` },
    });
    if (error) setError(error.message);
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setError(error.message);
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      profile: user ? profileOf(user) : null,
      error,
      signInWithGoogle,
      signOut,
    }),
    [status, user, error, signInWithGoogle, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
