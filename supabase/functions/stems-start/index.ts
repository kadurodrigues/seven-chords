// Called by the app (supabase.functions.invoke("stems-start")) for the signed-in
// owner of a song. Starting a split costs money, so only the app's admins
// (public.app_admins) can start one; checking on a job is open to its owner:
//   { songId, action: "start" }  sends the song's recording to Replicate
//   { songId, action: "check" }  asks Replicate directly about a job that's gone
//                                quiet, in case its webhook never arrived
// Deployed with --no-verify-jwt: the caller's token is checked here instead, which
// works with both legacy and new Supabase API keys.

import {
  adminClient,
  BUCKET,
  env,
  getPrediction,
  markError,
  replicate,
  settle,
  type StemJob,
} from "../_shared/jobs.ts";
import {
  DAILY_LIMIT,
  type Prediction,
  predictionRequest,
  STALE_AFTER_MS,
} from "../_shared/replicate.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (request.method !== "POST") return reply(405, { error: "Use POST." });

  const db = adminClient();
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return reply(401, { error: "Sign in again to split into parts." });

  let songId = "";
  let action = "";
  try {
    const body = await request.json();
    songId = typeof body?.songId === "string" ? body.songId : "";
    action = typeof body?.action === "string" ? body.action : "";
  } catch {
    // Falls through to the check below.
  }
  if (!songId || (action !== "start" && action !== "check"))
    return reply(400, { error: "Expected { songId, action: 'start' | 'check' }." });

  const { data: song } = await db
    .from("songs")
    .select("id, user_id, audio_path")
    .eq("id", songId)
    .maybeSingle();
  if (!song || song.user_id !== user.id)
    return reply(404, { error: "Only the song's owner can split it into parts." });

  if (action === "start") {
    const { data: admin, error: adminError } = await db
      .from("app_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (adminError) {
      console.error("Couldn't check admins", adminError);
      return reply(500, { error: "Couldn't check who can split. Try again." });
    }
    if (!admin) return reply(403, { error: "Splitting into parts is for the app's admin only." });
  }

  return action === "start"
    ? await start(db, user.id, song.id, song.audio_path)
    : await check(db, song.id);
});

async function start(
  db: ReturnType<typeof adminClient>,
  userId: string,
  songId: string,
  audioPath: string,
) {
  if (!audioPath) return reply(400, { error: "Add a recording to the song first." });

  // Only jobs Replicate accepted count: one refused (e.g. out of credit) cost nothing.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await db
    .from("stem_jobs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("replicate_id", "")
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT)
    return reply(429, {
      error: `That's ${DAILY_LIMIT} separations in the last 24 hours, the daily limit. Try again tomorrow.`,
    });

  const { data: job, error: insertError } = await db
    .from("stem_jobs")
    .insert({ song_id: songId, user_id: userId, source_audio_path: audioPath })
    .select()
    .single<StemJob>();
  if (insertError) {
    // 23505: the one-active-job-per-song index. Hand back the job that's running.
    if (insertError.code === "23505") {
      const { data: active } = await db
        .from("stem_jobs")
        .select()
        .eq("song_id", songId)
        .in("status", ["queued", "running", "saving"])
        .maybeSingle<StemJob>();
      return reply(200, { job: active });
    }
    return reply(500, { error: `Couldn't start: ${insertError.message}` });
  }

  // Replicate fetches the private recording through a link that expires in an hour.
  const { data: signed, error: signError } = await db.storage
    .from(BUCKET)
    .createSignedUrl(audioPath, 60 * 60);
  if (signError || !signed) {
    await markError(db, job.id, "Couldn't read the song's recording.");
    return reply(500, { error: "Couldn't read the song's recording." });
  }

  const webhook = `${env("SUPABASE_URL")}/functions/v1/stems-webhook`;
  const response = await replicate("/predictions", {
    method: "POST",
    body: JSON.stringify(predictionRequest(signed.signedUrl, webhook)),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Replicate refused the prediction", response.status, detail);
    const message =
      response.status === 402
        ? "The Replicate account is out of credit or over its spending limit."
        : `Replicate didn't accept the job (${response.status}).`;
    await markError(db, job.id, message);
    return reply(502, { error: message });
  }
  const prediction = (await response.json()) as Prediction;

  const { data: running } = await db
    .from("stem_jobs")
    .update({ replicate_id: prediction.id, status: "running" })
    .eq("id", job.id)
    .select()
    .single<StemJob>();
  return reply(200, { job: running ?? job });
}

async function check(db: ReturnType<typeof adminClient>, songId: string) {
  const { data: job } = await db
    .from("stem_jobs")
    .select()
    .eq("song_id", songId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<StemJob>();
  if (!job) return reply(200, { job: null });

  const quietFor = Date.now() - new Date(job.updated_at).getTime();
  const active = job.status === "queued" || job.status === "running" || job.status === "saving";
  if (active && quietFor > STALE_AFTER_MS) {
    if (job.status === "saving" && quietFor > 3 * STALE_AFTER_MS) {
      await markError(db, job.id, "Saving the parts didn't finish. Try again.");
    } else if (!job.replicate_id && job.status === "queued") {
      await markError(db, job.id, "The separation never started. Try again.");
    } else if (job.replicate_id && job.status !== "saving") {
      try {
        await settle(db, job, await getPrediction(job.replicate_id));
      } catch (e) {
        console.error("Checking Replicate failed", e);
      }
    }
  }

  const { data: latest } = await db.from("stem_jobs").select().eq("id", job.id).single<StemJob>();
  return reply(200, { job: latest ?? job });
}
