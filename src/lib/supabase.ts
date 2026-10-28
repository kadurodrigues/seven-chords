import { createClient } from "@supabase/supabase-js";

import { deviceStorage } from "./borrowedDevice";
import type { Database } from "./database.types";

// The publishable key is meant to ship to browsers: row-level security in
// supabase/migrations decides what the signed-in user can read and write.
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY; see .env.example");
}

export const supabase = createClient<Database>(url, publishableKey, {
  auth: {
    // Google sends the browser back with ?code=, which the client exchanges for a session.
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // On a borrowed device the session lives in this tab only; see borrowedDevice.ts.
    storage: deviceStorage,
  },
});
