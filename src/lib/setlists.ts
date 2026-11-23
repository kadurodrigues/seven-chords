// Reading and writing setlists. Like the song library, they're whole-table queries
// cached on the device, so a setlist opens at a venue with no connection.

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import type { SetlistRow, SetlistSongRow } from "./database.types";
import { supabase } from "./supabase";

export type Setlist = SetlistRow;
export type SetlistEntry = SetlistSongRow;
export type SetlistFields = Pick<Setlist, "name" | "gig_date" | "notes">;

export const setlistsKey = ["setlists"] as const;
export const entriesKey = ["setlist_songs"] as const;

export function useSetlists() {
  return useQuery({
    queryKey: setlistsKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("setlists")
        .select("*")
        .order("gig_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** Every setlist's songs, in order. */
export function useEntries() {
  return useQuery({
    queryKey: entriesKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("setlist_songs").select("*").order("position");
      if (error) throw error;
      return data;
    },
  });
}

export function useSetlist(id: string | undefined) {
  const setlists = useSetlists();
  const entries = useEntries();
  return {
    setlist: setlists.data?.find((s) => s.id === id),
    entries: entries.data?.filter((e) => e.setlist_id === id) ?? [],
    isPending: setlists.isPending || entries.isPending,
  };
}

/** Creates the setlist when `id` is undefined, otherwise updates it. Resolves to the saved row. */
export function useSaveSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, fields }: { id?: string; fields: SetlistFields }) => {
      const query = id
        ? supabase.from("setlists").update(fields).eq("id", id)
        : supabase.from("setlists").insert(fields);
      const { data, error } = await query.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Setlist[]>(setlistsKey, (setlists = []) =>
        [...setlists.filter((s) => s.id !== saved.id), saved].sort((a, b) =>
          b.gig_date.localeCompare(a.gig_date),
        ),
      );
    },
  });
}

/** Moves a played setlist into Archived (or back out). Owner only. */
export function useArchiveSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { data, error } = await supabase
        .from("setlists")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onMutate: ({ id, archived }) =>
      queryClient.setQueryData<Setlist[]>(setlistsKey, (setlists = []) =>
        setlists.map((s) =>
          s.id === id ? { ...s, archived_at: archived ? new Date().toISOString() : null } : s,
        ),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: setlistsKey }),
  });
}

/** Whether a setlist's gig is still ahead (or today), so it can be shared. */
export function isUpcoming(setlist: Pick<Setlist, "gig_date">, today = todayIso()): boolean {
  return setlist.gig_date >= today;
}

export function useDeleteSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("setlists").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, id) => {
      queryClient.setQueryData<Setlist[]>(setlistsKey, (setlists = []) =>
        setlists.filter((s) => s.id !== id),
      );
      // The database removed its entries too.
      setEntries(queryClient, (entries) => entries.filter((e) => e.setlist_id !== id));
    },
  });
}

/** Appends songs to the end of a setlist, in the order given. */
export function useAddToSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ setlistId, songIds }: { setlistId: string; songIds: string[] }) => {
      const current = (queryClient.getQueryData<SetlistEntry[]>(entriesKey) ?? []).filter(
        (e) => e.setlist_id === setlistId,
      );
      const last = Math.max(0, ...current.map((e) => e.position));
      const rows = songIds.map((songId, i) => ({
        setlist_id: setlistId,
        song_id: songId,
        position: last + i + 1,
      }));
      const { data, error } = await supabase.from("setlist_songs").insert(rows).select();
      if (error) throw error;
      return data;
    },
    onSuccess: (added) => setEntries(queryClient, (entries) => sortEntries([...entries, ...added])),
  });
}

export function useRemoveFromSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entryId: string) => {
      const { error } = await supabase.from("setlist_songs").delete().eq("id", entryId);
      if (error) throw error;
    },
    onMutate: (entryId) =>
      setEntries(queryClient, (entries) => entries.filter((e) => e.id !== entryId)),
    onError: () => queryClient.invalidateQueries({ queryKey: entriesKey }),
  });
}

/**
 * Sets who sings a song at this gig and which instrument starts it alone (empty
 * for none). Owner only.
 */
export function useSetEntryDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      entryId,
      singer,
      intro,
    }: {
      entryId: string;
      singer: string;
      intro: string;
    }) => {
      const { error } = await supabase
        .from("setlist_songs")
        .update({ singer, intro })
        .eq("id", entryId);
      if (error) throw error;
    },
    onMutate: ({ entryId, singer, intro }) =>
      setEntries(queryClient, (entries) =>
        entries.map((e) => (e.id === entryId ? { ...e, singer, intro } : e)),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: entriesKey }),
  });
}

/**
 * Moves an entry one place up or down. It gets a position between its new
 * neighbours, so only its own row is written.
 */
export function useMoveInSetlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ entryId, position }: { entryId: string; position: number }) => {
      const { error } = await supabase.from("setlist_songs").update({ position }).eq("id", entryId);
      if (error) throw error;
    },
    onMutate: ({ entryId, position }) =>
      setEntries(queryClient, (entries) =>
        sortEntries(entries.map((e) => (e.id === entryId ? { ...e, position } : e))),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: entriesKey }),
  });
}

/**
 * The position that puts `entries[index]` one place earlier (`-1`) or later (`1`),
 * or null when it is already first or last.
 */
export function positionForMove(
  entries: SetlistEntry[],
  index: number,
  direction: -1 | 1,
): number | null {
  const target = index + direction;
  if (target < 0 || target >= entries.length) return null;
  // The two entries the moved one will sit between.
  const before = direction === -1 ? entries[target - 1] : entries[target];
  const after = direction === -1 ? entries[target] : entries[target + 1];
  if (!before) return after.position - 1;
  if (!after) return before.position + 1;
  return (before.position + after.position) / 2;
}

function setEntries(queryClient: QueryClient, update: (entries: SetlistEntry[]) => SetlistEntry[]) {
  queryClient.setQueryData<SetlistEntry[]>(entriesKey, (entries = []) => update(entries));
}

function sortEntries(entries: SetlistEntry[]): SetlistEntry[] {
  return entries.sort((a, b) => a.position - b.position);
}

/** Gig dates are plain dates; read them as local days so they never shift a day. */
export function parseGigDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatGigDate(date: string): string {
  return parseGigDate(date).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** How far the gig is from today, in words: "Today", "In 3 days", "Played". */
export function gigWhen(date: string, today = todayIso()): string {
  const days = Math.round(
    (parseGigDate(date).getTime() - parseGigDate(today).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1) return `In ${days} days`;
  return "Played";
}
