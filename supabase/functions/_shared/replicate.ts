// Talking to Replicate's Demucs model, with no Deno- or Node-only APIs so vitest can
// test it too (supabase/functions/_shared/replicate.test.ts). Web Crypto and fetch
// are global in both.

/**
 * ryan5453/demucs, pinned. Its newest version (ff5ad47…) only serves 4-stem
 * htdemucs; this one (tag 22.04) still offers htdemucs_6s. Check the input schema at
 * replicate.com/ryan5453/demucs/versions before changing it.
 */
export const REPLICATE_VERSION = "5a7041cc9b82e5a558fea6b3d7b12dea89625e89da33f0447bd727c2d0ab9e77";

/** Same ids as src/lib/stems.ts (functions are deployed on their own, so it's copied). */
export const STEM_IDS = ["vocals", "drums", "bass", "guitar", "piano", "other"] as const;
export type StemId = (typeof STEM_IDS)[number];

/** Separations per user in any 24 hours. Each one costs real money on Replicate. */
export const DAILY_LIMIT = 20;

/** A job with no word from Replicate for this long is checked by asking Replicate directly. */
export const STALE_AFTER_MS = 4 * 60 * 1000;

/** How old a webhook's timestamp may be before it's treated as a replay. */
const WEBHOOK_TOLERANCE_S = 5 * 60;

export type Prediction = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: unknown;
  error?: unknown;
};

/** The body for POST https://api.replicate.com/v1/predictions. */
export function predictionRequest(audioUrl: string, webhookUrl: string) {
  return {
    version: REPLICATE_VERSION,
    input: {
      audio: audioUrl,
      model: "htdemucs_6s",
      output_format: "mp3",
      // The bucket takes files up to 25 MB; 192 kbps keeps even a 15-minute live
      // take under it, and matches the quality gate's local runs.
      mp3_bitrate: 192,
    },
    webhook: webhookUrl,
    webhook_events_filter: ["completed"],
  };
}

/**
 * Stem name → download URL from a finished prediction. The model returns an object
 * keyed by stem; an array of file URLs is handled too, matching on the file name.
 */
export function stemUrls(output: unknown): Partial<Record<StemId, string>> {
  const out: Partial<Record<StemId, string>> = {};
  const add = (label: string, value: unknown) => {
    if (typeof value !== "string" || !/^https:\/\//.test(value)) return;
    const id = stemIdIn(label);
    if (id && !out[id]) out[id] = value;
  };
  if (Array.isArray(output)) {
    for (const url of output) if (typeof url === "string") add(url.split("?")[0]!, url);
  } else if (output && typeof output === "object") {
    for (const [key, value] of Object.entries(output)) add(key, value);
  }
  return out;
}

function stemIdIn(label: string): StemId | null {
  const base = label
    .toLowerCase()
    .replace(/^.*\//, "")
    .replace(/\.[a-z0-9]+$/, "");
  return (
    STEM_IDS.find((id) => base === id) ??
    STEM_IDS.find((id) => new RegExp(`(?:^|[^a-z])${id}(?:[^a-z]|$)`).test(base)) ??
    null
  );
}

/** A short message for the owner when Replicate couldn't separate the song. */
export function failureMessage(prediction: Prediction): string {
  if (prediction.status === "canceled") return "The separation was cancelled.";
  const raw = typeof prediction.error === "string" ? prediction.error.trim() : "";
  const first = raw.split("\n")[0] ?? "";
  return `Demucs couldn't separate this recording${first ? `: ${first.slice(0, 300)}` : "."}`;
}

/**
 * Checks a webhook really came from Replicate: an HMAC-SHA256 of
 * `${id}.${timestamp}.${body}` keyed with the secret's base64 part (after
 * "whsec_"), compared with each "v1,<base64>" entry in the signature header.
 * See replicate.com/docs/topics/webhooks/verify-webhook.
 */
export async function verifyWebhook({
  id,
  timestamp,
  signature,
  body,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
}: {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  secret: string;
  nowSeconds?: number;
}): Promise<boolean> {
  if (!id || !timestamp || !signature || !secret) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(nowSeconds - sent) > WEBHOOK_TOLERANCE_S) return false;

  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = fromBase64(secret.replace(/^whsec_/, ""));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)),
  );
  const expected = toBase64(mac);
  return signature
    .split(" ")
    .map((entry) => entry.replace(/^v1,/, ""))
    .some((candidate) => constantTimeEqual(candidate, expected));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
