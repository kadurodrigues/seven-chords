// Single songs shared with bandmates, view only, like setlist sharing (lib/shares)
// but without a setlist. One query has both directions: the people you invited to
// your songs, and the songs others shared with you. A shared song is readable with
// its recording, Mixer parts and sync marks. Before the song_sharing migration has
// run the query fails, and there's simply nothing shared.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SongShareRow } from "./database.types";
import { normalizeEmail } from "./shares";
import { songsKey, type Song } from "./songs";
import { supabase } from "./supabase";

export type SongShare = SongShareRow;

export const songSharesKey = ["song_shares"] as const;

export function useSongShares() {
  return useQuery({
    queryKey: songSharesKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("song_shares").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

export function useInviteToSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (invite: { songId: string; email: string; ownerName: string }) => {
      const email = normalizeEmail(invite.email);
      const { data, error } = await supabase
        .from("song_shares")
        .insert({ song_id: invite.songId, email, owner_name: invite.ownerName })
        .select()
        .single();
      if (error)
        throw new Error(
          error.code === "23505"
            ? `${email} already has this song.`
            : `Couldn't share it: ${error.message}`,
        );
      return data;
    },
    onSuccess: (share) =>
      queryClient.setQueryData<SongShare[]>(songSharesKey, (shares = []) => [...shares, share]),
  });
}

/**
 * Ends a song share: the owner taking someone off, or the bandmate leaving.
 * Leaving drops the song from this device too, unless a shared setlist still has it.
 */
export function useRemoveSongShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ share }: { share: SongShare; leaving: boolean }) => {
      const { error } = await supabase.from("song_shares").delete().eq("id", share.id);
      if (error) throw error;
    },
    onMutate: ({ share }) =>
      queryClient.setQueryData<SongShare[]>(songSharesKey, (shares = []) =>
        shares.filter((s) => s.id !== share.id),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: songSharesKey }),
    onSuccess: (_, { leaving }) => {
      if (leaving) void queryClient.invalidateQueries({ queryKey: songsKey });
    },
  });
}

/** Marks a song share as opened, so it's no longer new. */
export function useMarkSongShareSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (shareId: string) => {
      const { error } = await supabase
        .from("song_shares")
        .update({ seen_at: new Date().toISOString() })
        .eq("id", shareId);
      if (error) throw error;
    },
    onMutate: (shareId) =>
      queryClient.setQueryData<SongShare[]>(songSharesKey, (shares = []) =>
        shares.map((s) => (s.id === shareId ? { ...s, seen_at: new Date().toISOString() } : s)),
      ),
  });
}

/** Songs shared with you on their own, newest share first, with who shared each. */
export function sharedWithMe(
  songs: Song[] | undefined,
  shares: SongShare[] | undefined,
  me: string | undefined,
): { song: Song; share: SongShare }[] {
  if (!songs || !shares || !me) return [];
  return shares
    .filter((share) => share.owner_id !== me)
    .flatMap((share) => {
      const song = songs.find((s) => s.id === share.song_id && s.user_id !== me);
      return song ? [{ song, share }] : [];
    })
    .reverse();
}
