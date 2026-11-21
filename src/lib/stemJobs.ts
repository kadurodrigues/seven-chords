// Automatic stem separation: asking the stems-start edge function to send a song's
// recording to Replicate, and following the job until the stems are attached.
// The server does the work; this only starts it and watches the stem_jobs row.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";

import type { StemJobRow } from "./database.types";
import { songsKey, type Song } from "./songs";
import { hasAudioStems, readAudioStems } from "./stems";
import { supabase } from "./supabase";

export type StemJob = StemJobRow;

/** How often to look at a job while it's running. */
const POLL_MS = 4000;
/** After this long without news, ask the server to check with Replicate directly. */
const STALE_MS = 4 * 60 * 1000;
/** And then at most this often. */
const CHECK_EVERY_MS = 60 * 1000;

export const stemJobKey = (songId: string) => ["stemJob", songId] as const;

export function isActive(job: StemJob | null | undefined): boolean {
  return job?.status === "queued" || job?.status === "running" || job?.status === "saving";
}

/** Stems that came from a recording the song no longer has. */
export function stemsOutdated(song: Song, job: StemJob | null | undefined): boolean {
  return (
    job?.status === "ready" &&
    hasAudioStems(readAudioStems(song.audio_stems)) &&
    job.source_audio_path !== song.audio_path
  );
}

/** The song's latest separation, refreshed every few seconds while it runs. */
export function useStemJob(songId: string | undefined) {
  const queryClient = useQueryClient();
  const lastCheck = useRef(0);

  const query = useQuery({
    queryKey: stemJobKey(songId ?? ""),
    enabled: Boolean(songId),
    queryFn: async (): Promise<StemJob | null> => {
      if (!songId) return null;
      const { data, error } = await supabase
        .from("stem_jobs")
        .select("*")
        .eq("song_id", songId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      // A webhook can go missing; when a job has gone quiet, have the server ask
      // Replicate itself, which also finishes the job if it's done.
      if (
        data &&
        isActive(data) &&
        Date.now() - new Date(data.updated_at).getTime() > STALE_MS &&
        Date.now() - lastCheck.current > CHECK_EVERY_MS
      ) {
        lastCheck.current = Date.now();
        return await invoke(songId, "check").catch(() => data);
      }
      return data;
    },
    refetchInterval: (q) => (isActive(q.state.data) ? POLL_MS : false),
  });

  // Once the stems are attached, reload the song so the mixer sees them.
  const status = query.data?.status;
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current && previous.current !== "ready" && status === "ready")
      void queryClient.invalidateQueries({ queryKey: songsKey });
    previous.current = status;
  }, [status, queryClient]);

  return query;
}

/** Starts separating a song's saved recording. Resolves to the job. */
export function useSeparateStems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (songId: string) => invoke(songId, "start"),
    onSuccess: (job, songId) => queryClient.setQueryData(stemJobKey(songId), job),
  });
}

async function invoke(songId: string, action: "start" | "check"): Promise<StemJob | null> {
  const { data, error } = await supabase.functions.invoke<{ job: StemJob | null }>("stems-start", {
    body: { songId, action },
  });
  if (error) {
    // The function answers errors as { error: "…" }, written for people.
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null as { error?: string } | null);
      if (body?.error) throw new Error(body.error);
    }
    throw new Error(
      navigator.onLine ? "Couldn't reach the part splitter." : "Splitting needs a connection.",
    );
  }
  return data?.job ?? null;
}
