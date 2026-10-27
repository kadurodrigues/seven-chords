// Reading and writing songs. The whole library is one query, cached on the device
// (see main.tsx), so every song that has loaded once stays readable offline.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SongRow } from "./database.types";
import { supabase } from "./supabase";

export type Song = SongRow;
export type SongFields = Pick<Song, "title" | "artist" | "key" | "capo" | "content">;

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
    mutationFn: async ({ id, fields }: { id?: string; fields: SongFields }) => {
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

/** Remembers how far a song is transposed. Updates the cache at once and saves behind. */
export function useSaveTranspose() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, transpose }: { id: string; transpose: number }) => {
      const { error } = await supabase.from("songs").update({ transpose }).eq("id", id);
      if (error) throw error;
    },
    onMutate: ({ id, transpose }) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) =>
        songs.map((s) => (s.id === id ? { ...s, transpose } : s)),
      );
    },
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
