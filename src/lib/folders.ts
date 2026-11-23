// Folders for organizing songs on the Songs tab (see the song_folders migration).
// Private to each person; a song can be in any number of folders, including songs
// bandmates shared. Like songs, they're whole-table queries cached on the device.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { SongFolderItemRow, SongFolderRow } from "./database.types";
import type { Song } from "./songs";
import { supabase } from "./supabase";

export type Folder = SongFolderRow;
export type FolderItem = SongFolderItemRow;

export const foldersKey = ["song_folders"] as const;
export const folderItemsKey = ["song_folder_items"] as const;

/** Your folders, A–Z. */
export function useFolders() {
  return useQuery({
    queryKey: foldersKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("song_folders").select("*");
      if (error) throw error;
      return sortFolders(data);
    },
  });
}

/** Which songs are in which of your folders. */
export function useFolderItems() {
  return useQuery({
    queryKey: folderItemsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("song_folder_items").select("*");
      if (error) throw error;
      return data;
    },
  });
}

export function sortFolders(folders: Folder[]): Folder[] {
  return [...folders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** The songs in a folder, in the order given; ones you can no longer read are left out. */
export function songsInFolder(songs: Song[], items: FolderItem[], folderId: string): Song[] {
  const ids = new Set(items.filter((i) => i.folder_id === folderId).map((i) => i.song_id));
  return songs.filter((song) => ids.has(song.id));
}

/** How many of the given (readable) songs each folder holds. */
export function folderCounts(songs: Song[], items: FolderItem[]): Map<string, number> {
  const readable = new Set(songs.map((s) => s.id));
  const counts = new Map<string, number>();
  for (const item of items)
    if (readable.has(item.song_id))
      counts.set(item.folder_id, (counts.get(item.folder_id) ?? 0) + 1);
  return counts;
}

/** What to add and take away to go from the folders a song is in to the ones picked. */
export function folderChanges(
  saved: string[],
  picked: string[],
): { folderId: string; inFolder: boolean }[] {
  return [
    ...picked.filter((id) => !saved.includes(id)).map((folderId) => ({ folderId, inFolder: true })),
    ...saved
      .filter((id) => !picked.includes(id))
      .map((folderId) => ({ folderId, inFolder: false })),
  ];
}

/** A name for a folder, trimmed; or why it can't be used. */
export function folderNameProblem(name: string, folders: Folder[], except?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give the folder a name.";
  if (trimmed.length > 60) return "Keep the name to 60 characters.";
  const taken = folders.some(
    (f) => f.id !== except && f.name.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  return taken ? `You already have a folder called “${trimmed}”.` : null;
}

function nameError(error: { code?: string; message: string }, name: string): Error {
  return new Error(
    error.code === "23505"
      ? `You already have a folder called “${name.trim()}”.`
      : `Couldn't save the folder: ${error.message}`,
  );
}

export function useCreateFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase
        .from("song_folders")
        .insert({ name: name.trim() })
        .select()
        .single();
      if (error) throw nameError(error, name);
      return data;
    },
    onSuccess: (folder) =>
      queryClient.setQueryData<Folder[]>(foldersKey, (folders = []) =>
        sortFolders([...folders, folder]),
      ),
  });
}

export function useRenameFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error } = await supabase
        .from("song_folders")
        .update({ name: name.trim() })
        .eq("id", id)
        .select()
        .single();
      if (error) throw nameError(error, name);
      return data;
    },
    onSuccess: (folder) =>
      queryClient.setQueryData<Folder[]>(foldersKey, (folders = []) =>
        sortFolders(folders.map((f) => (f.id === folder.id ? folder : f))),
      ),
  });
}

/** Deletes a folder; its songs stay in the library. */
export function useDeleteFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("song_folders").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: (id) => {
      queryClient.setQueryData<Folder[]>(foldersKey, (folders = []) =>
        folders.filter((f) => f.id !== id),
      );
      queryClient.setQueryData<FolderItem[]>(folderItemsKey, (items = []) =>
        items.filter((i) => i.folder_id !== id),
      );
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: foldersKey });
      void queryClient.invalidateQueries({ queryKey: folderItemsKey });
    },
  });
}

/** Puts a song in a folder, or takes it out. */
export function useToggleFolderSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      folderId,
      songId,
      inFolder,
    }: {
      folderId: string;
      songId: string;
      inFolder: boolean;
    }) => {
      const { error } = inFolder
        ? await supabase.from("song_folder_items").insert({ folder_id: folderId, song_id: songId })
        : await supabase
            .from("song_folder_items")
            .delete()
            .eq("folder_id", folderId)
            .eq("song_id", songId);
      // Already there (a double tap): nothing to do.
      if (error && error.code !== "23505") throw error;
    },
    onMutate: ({ folderId, songId, inFolder }) =>
      queryClient.setQueryData<FolderItem[]>(folderItemsKey, (items = []) => {
        const rest = items.filter((i) => !(i.folder_id === folderId && i.song_id === songId));
        return inFolder
          ? [
              ...rest,
              {
                folder_id: folderId,
                song_id: songId,
                user_id: "",
                created_at: new Date().toISOString(),
              },
            ]
          : rest;
      }),
    onError: () => queryClient.invalidateQueries({ queryKey: folderItemsKey }),
  });
}
