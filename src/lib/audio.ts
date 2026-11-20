// Song recordings: uploading them to Supabase Storage, and keeping a copy on the
// device so they play with no connection. Copies live in the browser's Cache
// Storage, one entry per file path; a replaced recording gets a new path, so an
// old copy is never mistaken for the new one.

import { isBorrowed } from "./borrowedDevice";
import type { AudioStemId } from "./stems";
import { supabase } from "./supabase";

const BUCKET = "song-audio";
const CACHE = "seven-chords-audio";
/** The bucket's own limit; checked here too, to say so before uploading. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

/** File types the bucket takes, by extension. */
const TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/mp4",
};

/** The extension and content type to store a file under, or null for other formats. */
export function audioFormat(fileName: string): { extension: string; contentType: string } | null {
  const extension = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  const contentType = TYPES[extension];
  return contentType ? { extension, contentType } : null;
}

/** Why a file can't be used as a recording, or null when it can. */
export function audioFileProblem(file: File): string | null {
  if (!audioFormat(file.name)) return "Use an MP3 or M4A file.";
  if (file.size > MAX_AUDIO_BYTES)
    return `That file is ${Math.round(file.size / 1024 / 1024)} MB; the limit is 25 MB. An MP3 at 160–192 kbps keeps a song well under it.`;
  return null;
}

/** Uploads a recording for a song and resolves to its storage path. */
export async function uploadSongAudio(userId: string, songId: string, file: File): Promise<string> {
  return uploadAudioFile(userId, songId, file, crypto.randomUUID());
}

/**
 * Uploads one Demucs stem for a song. Lives in the same folder as the recording,
 * named so a leftover can be told apart when cleaning up.
 */
export async function uploadSongStem(
  userId: string,
  songId: string,
  stem: AudioStemId,
  file: File,
): Promise<string> {
  return uploadAudioFile(userId, songId, file, `stem-${stem}-${crypto.randomUUID()}`);
}

async function uploadAudioFile(
  userId: string,
  songId: string,
  file: File,
  basename: string,
): Promise<string> {
  const format = audioFormat(file.name);
  if (!format) throw new Error("Use an MP3 or M4A file.");
  const path = `${userId}/${songId}/${basename}.${format.extension}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: format.contentType,
    // Each path's content never changes.
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  // Saved on this device straight away: whoever uploads it will want to play it.
  await keep(path, file);
  return path;
}

/** Removes recordings from storage and from this device. Best effort: a leftover file is harmless. */
export async function removeSongAudio(paths: string[]) {
  const real = paths.filter(Boolean);
  if (real.length === 0) return;
  await supabase.storage.from(BUCKET).remove(real);
  await Promise.all(real.map(forget));
}

/** Every recording stored for a song, e.g. to clean up when the song is deleted. */
export async function songAudioPaths(userId: string, songId: string): Promise<string[]> {
  const folder = `${userId}/${songId}`;
  const { data } = await supabase.storage.from(BUCKET).list(folder);
  return (data ?? []).map((file) => `${folder}/${file.name}`);
}

/** In-flight downloads by storage path, so concurrent callers share one request. */
const downloads = new Map<string, Promise<Blob>>();

/** The recording, from this device when it's been saved here, otherwise downloaded (and saved). */
export async function loadSongAudio(path: string): Promise<Blob> {
  const saved = await open().then((cache) => cache?.match(cacheUrl(path)));
  if (saved) return saved.blob();
  let pending = downloads.get(path);
  if (!pending) {
    pending = (async () => {
      const { data, error } = await supabase.storage.from(BUCKET).download(path);
      if (error) throw error;
      await keep(path, data);
      return data;
    })().finally(() => {
      downloads.delete(path);
    });
    downloads.set(path, pending);
  }
  return pending;
}

/** Whether the recording is saved on this device, so it plays offline. */
export async function isSongAudioSaved(path: string): Promise<boolean> {
  const cache = await open();
  return Boolean(await cache?.match(cacheUrl(path)));
}

/**
 * Saves recordings on this device ahead of time, one at a time, skipping ones already
 * saved. Resolves to how many are saved once it's done; failures are skipped.
 */
export async function saveSongAudio(paths: string[]): Promise<number> {
  let saved = 0;
  for (const path of new Set(paths.filter(Boolean))) {
    if (await isSongAudioSaved(path)) saved++;
    else if (
      await loadSongAudio(path).then(
        () => true,
        () => false,
      )
    )
      saved++;
  }
  return saved;
}

/** Drops saved recordings that no song uses any more. */
export async function pruneSongAudio(inUse: Iterable<string>) {
  const cache = await open();
  if (!cache) return;
  const keepUrls = new Set([...inUse].filter(Boolean).map(cacheUrl));
  for (const request of await cache.keys())
    if (!keepUrls.has(request.url)) await cache.delete(request);
}

/** Forgets every saved recording, as signing out does. */
export async function clearSongAudio() {
  try {
    await caches.delete(CACHE);
  } catch {
    // No Cache Storage: nothing was saved.
  }
}

// The cache key is a made-up address on the app's own origin; nothing ever fetches it.
function cacheUrl(path: string): string {
  return new URL(`/__song-audio/${path}`, location.origin).href;
}

async function open(): Promise<Cache | null> {
  // A borrowed device keeps nothing once the browser closes, recordings included.
  if (isBorrowed() || typeof caches === "undefined") return null;
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function keep(path: string, data: Blob) {
  const cache = await open();
  if (!cache) return;
  try {
    // Ask the browser not to clear saved data under storage pressure; it may still say no.
    void navigator.storage?.persist?.();
    await cache.put(cacheUrl(path), new Response(data, { headers: { "Content-Type": data.type } }));
  } catch {
    // Out of space: it still plays now, it just won't be there offline.
  }
}

async function forget(path: string) {
  await open().then((cache) => cache?.delete(cacheUrl(path)));
}
