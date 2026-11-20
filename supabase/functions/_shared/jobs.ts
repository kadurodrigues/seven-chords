// Shared by stems-start and stems-webhook: the service-role client, calls to
// Replicate, and finishing a job once Replicate is done.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import { failureMessage, type Prediction, STEM_IDS, type StemId, stemUrls } from "./replicate.ts";

export const BUCKET = "song-audio";

export type StemJob = {
  id: string;
  song_id: string;
  user_id: string;
  status: "queued" | "running" | "saving" | "ready" | "error";
  replicate_id: string;
  source_audio_path: string;
  error: string;
  created_at: string;
  updated_at: string;
};

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}; see docs/stems-experimental.md`);
  return value;
}

/** Bypasses row-level security: only ever used for rows we've checked belong to the user. */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function replicate(path: string, init: RequestInit = {}): Promise<Response> {
  return await fetch(`https://api.replicate.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env("REPLICATE_API_TOKEN")}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

export async function getPrediction(id: string): Promise<Prediction> {
  const response = await replicate(`/predictions/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error(`Replicate answered ${response.status}`);
  return (await response.json()) as Prediction;
}

export async function markError(db: SupabaseClient, jobId: string, message: string) {
  await db
    .from("stem_jobs")
    .update({
      status: "error",
      error: message.slice(0, 500),
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .in("status", ["queued", "running", "saving"]);
}

/**
 * Moves a job on from what Replicate reports. Safe to call more than once and from
 * both functions at once: only the call that flips the job to "saving" copies files.
 */
export async function settle(db: SupabaseClient, job: StemJob, prediction: Prediction) {
  if (job.status === "ready" || job.status === "error") return;

  if (prediction.status === "starting" || prediction.status === "processing") {
    if (job.status === "queued")
      await db
        .from("stem_jobs")
        .update({ status: "running" })
        .eq("id", job.id)
        .eq("status", "queued");
    return;
  }

  if (prediction.status !== "succeeded") {
    await markError(db, job.id, failureMessage(prediction));
    return;
  }

  const urls = stemUrls(prediction.output);
  if (Object.keys(urls).length === 0) {
    await markError(db, job.id, "Demucs finished but returned no stems.");
    return;
  }

  const { data: claimed } = await db
    .from("stem_jobs")
    .update({ status: "saving" })
    .eq("id", job.id)
    .in("status", ["queued", "running"])
    .select("id");
  if (!claimed?.length) return; // Another call is already saving it.

  const uploaded: string[] = [];
  try {
    const next: Partial<Record<StemId, string>> = {};
    // One at a time keeps memory low: each stem is several MB.
    for (const id of STEM_IDS) {
      const url = urls[id];
      if (!url) continue;
      const file = await fetch(url);
      if (!file.ok) throw new Error(`Couldn't download the ${id} stem (${file.status}).`);
      const path = `${job.user_id}/${job.song_id}/stem-${id}-${crypto.randomUUID()}.mp3`;
      // Raw bytes, not file.blob(): Replicate serves application/octet-stream, and a
      // Blob's own type overrides contentType, which the audio-only bucket refuses.
      const { error } = await db.storage.from(BUCKET).upload(path, await file.arrayBuffer(), {
        contentType: "audio/mpeg",
        cacheControl: "31536000",
        upsert: false,
      });
      if (error) throw new Error(`Couldn't store the ${id} stem: ${error.message}`);
      uploaded.push(path);
      next[id] = path;
    }

    const { data: song } = await db
      .from("songs")
      .select("audio_stems")
      .eq("id", job.song_id)
      .maybeSingle();
    if (!song) throw new Error("The song was deleted.");

    const { error } = await db.from("songs").update({ audio_stems: next }).eq("id", job.song_id);
    if (error) throw new Error(`Couldn't attach the stems: ${error.message}`);

    // The whole set is replaced, so every earlier stem file can go.
    const old = Object.values((song.audio_stems ?? {}) as Record<string, string>).filter(
      (path) => typeof path === "string" && path && !uploaded.includes(path),
    );
    if (old.length) await db.storage.from(BUCKET).remove(old);

    await db
      .from("stem_jobs")
      .update({ status: "ready", error: "", finished_at: new Date().toISOString() })
      .eq("id", job.id);
  } catch (e) {
    if (uploaded.length) await db.storage.from(BUCKET).remove(uploaded);
    await markError(db, job.id, e instanceof Error ? e.message : "Couldn't save the stems.");
  }
}
