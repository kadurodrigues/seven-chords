import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { failureMessage, predictionRequest, stemUrls, verifyWebhook } from "./replicate.ts";

const SECRET = "whsec_" + Buffer.from("not-a-real-secret-32-bytes-long!").toString("base64");

function sign(id: string, timestamp: string, body: string, secret = SECRET) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return "v1," + createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
}

describe("verifyWebhook", () => {
  const id = "msg_123";
  const timestamp = "1763600000";
  const body = '{"id":"abc","status":"succeeded"}';
  const now = 1763600010;

  it("accepts a correctly signed request", async () => {
    const signature = sign(id, timestamp, body);
    expect(
      await verifyWebhook({ id, timestamp, signature, body, secret: SECRET, nowSeconds: now }),
    ).toBe(true);
  });

  it("accepts when any of several signatures matches", async () => {
    const signature = `v1,bm90LWl0 ${sign(id, timestamp, body)}`;
    expect(
      await verifyWebhook({ id, timestamp, signature, body, secret: SECRET, nowSeconds: now }),
    ).toBe(true);
  });

  it("rejects a changed body, a wrong secret, or missing headers", async () => {
    const signature = sign(id, timestamp, body);
    expect(
      await verifyWebhook({
        id,
        timestamp,
        signature,
        body: body.replace("succeeded", "failed"),
        secret: SECRET,
        nowSeconds: now,
      }),
    ).toBe(false);
    const other = "whsec_" + Buffer.from("another-secret").toString("base64");
    expect(
      await verifyWebhook({ id, timestamp, signature, body, secret: other, nowSeconds: now }),
    ).toBe(false);
    expect(
      await verifyWebhook({
        id: null,
        timestamp,
        signature,
        body,
        secret: SECRET,
        nowSeconds: now,
      }),
    ).toBe(false);
  });

  it("rejects an old timestamp (replay)", async () => {
    const signature = sign(id, timestamp, body);
    expect(
      await verifyWebhook({
        id,
        timestamp,
        signature,
        body,
        secret: SECRET,
        nowSeconds: now + 60 * 60,
      }),
    ).toBe(false);
  });
});

describe("stemUrls", () => {
  it("reads an object keyed by stem, skipping empty ones", () => {
    expect(
      stemUrls({
        vocals: "https://replicate.delivery/a/vocals.mp3",
        drums: "https://replicate.delivery/a/drums.mp3",
        bass: "https://replicate.delivery/a/bass.mp3",
        guitar: "https://replicate.delivery/a/guitar.mp3",
        piano: "https://replicate.delivery/a/piano.mp3",
        other: "https://replicate.delivery/a/other.mp3",
        no_vocals: null,
      }),
    ).toEqual({
      vocals: "https://replicate.delivery/a/vocals.mp3",
      drums: "https://replicate.delivery/a/drums.mp3",
      bass: "https://replicate.delivery/a/bass.mp3",
      guitar: "https://replicate.delivery/a/guitar.mp3",
      piano: "https://replicate.delivery/a/piano.mp3",
      other: "https://replicate.delivery/a/other.mp3",
    });
  });

  it("reads an array of file URLs by file name", () => {
    expect(
      stemUrls([
        "https://replicate.delivery/x/htdemucs_6s/song/guitar.mp3",
        "https://replicate.delivery/x/htdemucs_6s/song/other.mp3?sig=1",
      ]),
    ).toEqual({
      guitar: "https://replicate.delivery/x/htdemucs_6s/song/guitar.mp3",
      other: "https://replicate.delivery/x/htdemucs_6s/song/other.mp3?sig=1",
    });
  });

  it("ignores non-https values and unknown shapes", () => {
    expect(stemUrls({ vocals: "http://insecure/vocals.mp3", bass: 3 })).toEqual({});
    expect(stemUrls("nope")).toEqual({});
    expect(stemUrls(null)).toEqual({});
  });
});

describe("predictionRequest", () => {
  it("asks for the six-stem model as MP3 and only the completed webhook", () => {
    const req = predictionRequest("https://audio", "https://hook");
    expect(req.input).toMatchObject({
      audio: "https://audio",
      model: "htdemucs_6s",
      output_format: "mp3",
    });
    expect(req.webhook_events_filter).toEqual(["completed"]);
  });
});

describe("failureMessage", () => {
  it("keeps the first line of Replicate's error", () => {
    expect(failureMessage({ id: "1", status: "failed", error: "CUDA out of memory\ntrace…" })).toBe(
      "Demucs couldn't separate this recording: CUDA out of memory",
    );
    expect(failureMessage({ id: "1", status: "canceled" })).toBe("The separation was cancelled.");
  });
});
