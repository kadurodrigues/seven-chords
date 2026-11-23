// Setlists shared with bandmates, view only. One query has both directions: the
// people you invited to your setlists, and the setlists others shared with you.
// Before the sharing migration has run it fails, and there's simply nothing shared.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SetlistShareRow } from "./database.types";
import { entriesKey, setlistsKey, type Setlist, type SetlistEntry } from "./setlists";
import { songsKey } from "./songs";
import { supabase } from "./supabase";

export type Share = SetlistShareRow;

export const sharesKey = ["setlist_shares"] as const;

export function useShares() {
  return useQuery({
    queryKey: sharesKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("setlist_shares").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

/** Lower-cased and trimmed, as invites are stored and matched. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function looksLikeEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Emails typed into one box, separated by commas, semicolons, spaces or new lines:
 * normalized, without repeats, and split into ones that look like emails and ones
 * that don't.
 */
export function parseEmails(text: string): { valid: string[]; invalid: string[] } {
  const all = [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map(normalizeEmail)
        .filter(Boolean),
    ),
  ];
  return { valid: all.filter(looksLikeEmail), invalid: all.filter((e) => !looksLikeEmail(e)) };
}

export function useInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (invite: { setlistId: string; email: string; ownerName: string }) => {
      const email = normalizeEmail(invite.email);
      const { data, error } = await supabase
        .from("setlist_shares")
        .insert({ setlist_id: invite.setlistId, email, owner_name: invite.ownerName })
        .select()
        .single();
      if (error)
        throw new Error(
          error.code === "23505"
            ? `${email} already has this setlist.`
            : `Couldn't share it: ${error.message}`,
        );
      return data;
    },
    onSuccess: (share) =>
      queryClient.setQueryData<Share[]>(sharesKey, (shares = []) => [...shares, share]),
  });
}

/**
 * Ends a share: the owner taking someone off, or the bandmate leaving. Leaving
 * also drops the setlist from this device, since it's no longer readable.
 */
export function useRemoveShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ share }: { share: Share; leaving: boolean }) => {
      const { error } = await supabase.from("setlist_shares").delete().eq("id", share.id);
      if (error) throw error;
    },
    onMutate: ({ share }) =>
      queryClient.setQueryData<Share[]>(sharesKey, (shares = []) =>
        shares.filter((s) => s.id !== share.id),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: sharesKey }),
    onSuccess: (_, { share, leaving }) => {
      if (!leaving) return;
      queryClient.setQueryData<Setlist[]>(setlistsKey, (setlists = []) =>
        setlists.filter((s) => s.id !== share.setlist_id),
      );
      queryClient.setQueryData<SetlistEntry[]>(entriesKey, (entries = []) =>
        entries.filter((e) => e.setlist_id !== share.setlist_id),
      );
      void queryClient.invalidateQueries({ queryKey: songsKey });
    },
  });
}

/** Marks a share as opened, so it's no longer new. */
export function useMarkShareSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (shareId: string) => {
      const { error } = await supabase
        .from("setlist_shares")
        .update({ seen_at: new Date().toISOString() })
        .eq("id", shareId);
      if (error) throw error;
    },
    onMutate: (shareId) =>
      queryClient.setQueryData<Share[]>(sharesKey, (shares = []) =>
        shares.map((s) => (s.id === shareId ? { ...s, seen_at: new Date().toISOString() } : s)),
      ),
  });
}
