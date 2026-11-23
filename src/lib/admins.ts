// The app's admins (public.app_admins, added by hand). Only they can split a
// recording into parts, which costs money on Replicate; the server enforces it
// (supabase/functions/stems-start), and the app uses this to show the button.

import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/components/AuthProvider";

import { supabase } from "./supabase";

/** Whether the signed-in user is an admin. False while unknown, offline, or signed out. */
export function useIsAdmin(): boolean {
  const userId = useAuth().user?.id;
  const query = useQuery({
    queryKey: ["app_admin", userId ?? ""],
    enabled: Boolean(userId),
    queryFn: async () => {
      // RLS returns only the user's own row, if they have one.
      const { data, error } = await supabase
        .from("app_admins")
        .select("user_id")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
  });
  return query.data === true;
}
