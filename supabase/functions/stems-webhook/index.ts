// Replicate calls this when a separation finishes (webhook_events_filter:
// ["completed"]). Deployed with --no-verify-jwt, since Replicate has no Supabase
// token; the request is trusted only if its signature checks out against
// REPLICATE_WEBHOOK_SECRET.

import { adminClient, env, settle, type StemJob } from "../_shared/jobs.ts";
import { type Prediction, verifyWebhook } from "../_shared/replicate.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Use POST.", { status: 405 });

  const body = await request.text();
  const genuine = await verifyWebhook({
    id: request.headers.get("webhook-id"),
    timestamp: request.headers.get("webhook-timestamp"),
    signature: request.headers.get("webhook-signature"),
    body,
    secret: env("REPLICATE_WEBHOOK_SECRET"),
  });
  if (!genuine) return new Response("Bad signature.", { status: 401 });

  let prediction: Prediction;
  try {
    prediction = JSON.parse(body) as Prediction;
  } catch {
    return new Response("Bad body.", { status: 400 });
  }
  if (!prediction?.id) return new Response("No prediction id.", { status: 400 });

  const db = adminClient();
  const { data: job } = await db
    .from("stem_jobs")
    .select()
    .eq("replicate_id", prediction.id)
    .maybeSingle<StemJob>();
  // Not ours (or already deleted with its song): acknowledge so Replicate stops retrying.
  if (!job) return new Response("ok");

  // Copying six stems takes a few seconds; answer Replicate straight away and keep
  // working. If this run dies, the app's "check" call settles the job later.
  const work = settle(db, job, prediction).catch((e) => console.error("Settling failed", e));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);
  else await work;
  return new Response("ok");
});
