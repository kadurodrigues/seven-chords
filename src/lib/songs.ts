// Reading and writing songs. The whole library is one query, cached on the device
// (see main.tsx), so every song that has loaded once stays readable offline.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SongRow, SongSettingsRow } from "./database.types";
import { supabase } from "./supabase";

export type Song = SongRow;
export type SongFields = Pick<
  Song,
  "title" | "artist" | "key" | "chart_capo" | "content" | "youtube_url" | "intro"
>;

export const songsKey = ["songs"] as const;

export function useSongs() {
  return useQuery({
    queryKey: songsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("songs").select("*").order("title");
      if (error) throw error;
      return data;
    },
  });
}

export function useSong(id: string | undefined) {
  const songs = useSongs();
  return { ...songs, data: songs.data?.find((song) => song.id === id) };
}

/** Creates the song when `id` is undefined, otherwise updates it. Resolves to the saved row. */
export function useSaveSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      fields,
    }: {
      id?: string;
      /** Newer columns may be left out, so saving works before their migrations have run. */
      fields: Omit<SongFields, "youtube_url" | "intro"> &
        Partial<Pick<SongFields, "youtube_url" | "intro">> &
        Partial<Pick<Song, "capo">>;
    }) => {
      const query = id
        ? supabase.from("songs").update(fields).eq("id", id)
        : supabase.from("songs").insert({ ...fields, transpose: 0 });
      const { data, error } = await query.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) =>
        sortByTitle([...songs.filter((s) => s.id !== saved.id), saved]),
      );
    },
  });
}

export function useDeleteSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("songs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, id) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) => songs.filter((s) => s.id !== id));
      // The database also took the song out of every setlist.
      void queryClient.invalidateQueries({ queryKey: ["setlist_songs"] });
    },
  });
}

/** How a song is played, as chosen on the song screen rather than in the editor. */
export type PlaySettings = Partial<Pick<Song, "transpose" | "capo">>;

/** Remembers a song's key and capo. Updates the cache at once and saves behind. */
export function useSavePlaySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, settings }: { id: string; settings: PlaySettings }) => {
      const { error } = await supabase.from("songs").update(settings).eq("id", id);
      if (error) throw error;
    },
    onMutate: ({ id, settings }) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) =>
        songs.map((s) => (s.id === id ? { ...s, ...settings } : s)),
      );
    },
  });
}

export const songSettingsKey = ["song_settings"] as const;

/**
 * Your own key and capo for songs bandmates shared with you. Before the sharing
 * migration has run it fails, and shared songs open with the owner's settings.
 */
export function useSongSettings() {
  return useQuery({
    queryKey: songSettingsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("song_settings").select("*");
      if (error) throw error;
      return data;
    },
  });
}

/** Saves your key and capo for a shared song, leaving the owner's untouched. */
export function useSaveSongSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      row: Pick<SongSettingsRow, "user_id" | "song_id" | "transpose" | "capo">,
    ) => {
      const { error } = await supabase
        .from("song_settings")
        .upsert(row, { onConflict: "user_id,song_id" });
      if (error) throw error;
    },
    onMutate: (row) =>
      queryClient.setQueryData<SongSettingsRow[]>(songSettingsKey, (rows = []) => [
        ...rows.filter((r) => r.song_id !== row.song_id),
        { ...row, updated_at: new Date().toISOString() },
      ]),
  });
}

/** Case- and accent-insensitive, so "nao" finds "Não". */
export function matchesSearch(song: Song, search: string): boolean {
  const query = fold(search.trim());
  return !query || fold(`${song.title} ${song.artist}`).includes(query);
}

/** The letter a song is filed under: "É Tudo" under E, "1979" under #. */
export function indexLetter(song: Song): string {
  const first = fold(song.title.trim()).charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : "#";
}

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function sortByTitle(songs: Song[]): Song[] {
  return songs.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
}
