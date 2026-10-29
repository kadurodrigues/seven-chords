import type { EmailOtpType } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { supabase } from "@/lib/supabase";

const TYPES: EmailOtpType[] = ["email", "signup", "recovery"];

/**
 * /auth/confirm: where the links in sign-up and password-reset emails land. The
 * link carries a one-time token that's checked here, so it works on whichever
 * device the email is opened on, not only the one that asked for it.
 */
export function AuthConfirm() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const valid = Boolean(tokenHash && type && TYPES.includes(type));
  const [failed, setFailed] = useState(false);
  // A token works once; React's development double run mustn't spend it twice.
  const checked = useRef(false);

  useEffect(() => {
    if (!valid || checked.current) return;
    checked.current = true;
    void supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! }).then(({ error }) => {
      if (error) return setFailed(true);
      navigate(type === "recovery" ? "/set-password" : "/", { replace: true });
    });
  }, [valid, tokenHash, type, navigate]);

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-10 text-center">
      {valid && !failed ? (
        <p className="text-stone-500">Checking your link…</p>
      ) : (
        <div className="max-w-sm">
          <h1 className="text-xl font-bold">This link doesn't work anymore</h1>
          <p className="mt-2 text-stone-600 dark:text-stone-300">
            Links in our emails work once, for a limited time. Sign in, or ask for a new one from
            the sign-in page.
          </p>
          <Link
            to="/login"
            className="mt-6 inline-block font-semibold text-amber-700 underline dark:text-amber-400"
          >
            Go to sign in
          </Link>
        </div>
      )}
    </main>
  );
}
