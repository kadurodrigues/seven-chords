// Each person's first and last name (public.profiles), shown to bandmates instead
// of their email. The row is made by the database when the account is created,
// from the name typed at sign-up or Google's; the profile page changes it.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ProfileRow } from "./database.types";
import { supabase } from "./supabase";

export type ProfileName = Pick<ProfileRow, "first_name" | "last_name">;

export const MAX_NAME = 60;

export const profileKey = (userId: string) => ["profile", userId] as const;

/** "Ana Silva", or just whichever part is set; null when neither is. */
export function fullName(name: ProfileName | null | undefined): string | null {
  const full = [name?.first_name, name?.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return full || null;
}

/** "Ana Silva" → "AS"; "Ana" → "A". */
export function initials(name: string | null | undefined): string {
  return (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join("")
    .toUpperCase();
}

/** As stored: trimmed, with runs of spaces made single, and cut to fit. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME).trim();
}

/**
 * The signed-in person's profile. Null when it hasn't loaded, or before the
 * profiles migration has run.
 */
export function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: profileKey(userId ?? ""),
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useSaveProfile(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: ProfileName) => {
      const { data, error } = await supabase
        .from("profiles")
        .update({ first_name: cleanName(name.first_name), last_name: cleanName(name.last_name) })
        .eq("id", userId!)
        .select()
        .single();
      if (error) throw new Error(`Couldn't save your name: ${error.message}`);
      return data;
    },
    onSuccess: (profile) => queryClient.setQueryData(profileKey(profile.id), profile),
  });
}
