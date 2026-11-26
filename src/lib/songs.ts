// Reading and writing songs. The whole library is one query, cached on the device
// (see main.tsx), so every song that has loaded once stays readable offline.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SyncPoint } from "./audioSync";
import { removeSongAudio, songAudioPaths, uploadSongAudio } from "./audio";
import type { SongRow, SongSettingsRow } from "./database.types";
import { supabase } from "./supabase";

export type Song = SongRow;
export type SongFields = Pick<
  Song,
  "title" | "artist" | "key" | "chart_capo" | "content" | "audio_transpose"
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
      fields: Omit<SongFields, "audio_transpose"> &
        Partial<Pick<SongFields, "audio_transpose">> &
        Partial<Pick<Song, "capo" | "audio_sync" | "youtube_parts" | "bpm" | "time_signature">>;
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
      const owner = queryClient.getQueryData<Song[]>(songsKey)?.find((s) => s.id === id)?.user_id;
      const { error } = await supabase.from("songs").delete().eq("id", id);
      if (error) throw error;
      // Its recordings go too; one left behind only takes up space, so failures are ignored.
      if (owner)
        await songAudioPaths(owner, id)
          .then(removeSongAudio)
          .catch(() => undefined);
    },
    onSuccess: (_, id) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) => songs.filter((s) => s.id !== id));
      // The database also took the song out of every setlist.
      void queryClient.invalidateQueries({ queryKey: ["setlist_songs"] });
    },
  });
}

/**
 * Attaches a recording to a song (a File), or takes it off (null). The new file is
 * uploaded before the song points at it, and the old one removed after, so the
 * song never points at a missing file.
 */
export function useSetSongAudio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ song, file }: { song: Song; file: File | null }) => {
      const path = file ? await uploadSongAudio(song.user_id, song.id, file) : "";
      const { data, error } = await supabase
        .from("songs")
        // Marks made for the old recording don't fit a new one. Left out while there
        // are none, so this works before the audio_sync migration has run.
        .update({ audio_path: path, ...(song.audio_sync?.length && { audio_sync: [] }) })
        .eq("id", song.id)
        .select()
        .single();
      if (error) {
        if (path) await removeSongAudio([path]).catch(() => undefined);
        throw error;
      }
      if (song.audio_path) await removeSongAudio([song.audio_path]).catch(() => undefined);
      return data;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) =>
        songs.map((s) => (s.id === saved.id ? saved : s)),
      );
    },
  });
}

/** Saves the marks that sync a song's page to its recording (see lib/audioSync). */
export function useSaveAudioSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, points }: { id: string; points: SyncPoint[] }) => {
      const { data, error } = await supabase
        .from("songs")
        .update({ audio_sync: points })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Song[]>(songsKey, (songs = []) =>
        songs.map((s) => (s.id === saved.id ? saved : s)),
      );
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

/** The click track's tempo and where its beat is, as set on the song screen. */
export type ClickSettings = Partial<
  Pick<Song, "bpm" | "time_signature" | "click_beat" | "youtube_parts">
>;

/** Saves the click's settings for your own song. Updates the cache at once. */
export function useSaveClick() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, settings }: { id: string; settings: ClickSettings }) => {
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

/** Shown for songs with no artist, grouped last. */
export const NO_ARTIST = "No artist";

/**
 * Songs grouped by artist for the Songs tab: artists A–Z, ignoring case and
 * accents (so "Fhop" and "fhop" are one group, named as first written), songs in
 * the order given (by title), and songs with no artist last.
 */
export function groupByArtist(songs: Song[]): { artist: string; songs: Song[] }[] {
  const groups = new Map<string, { artist: string; songs: Song[] }>();
  for (const song of songs) {
    const artist = song.artist.trim();
    const key = artist ? fold(artist) : "";
    const group = groups.get(key) ?? { artist: artist || NO_ARTIST, songs: [] };
    group.songs.push(song);
    groups.set(key, group);
  }
  return [...groups]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([, group]) => group);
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
