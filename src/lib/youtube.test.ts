import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  YouTubeSyncedPlayer,
  embedUrl,
  formatClock,
  parseClock,
  parseYouTube,
  partAt,
  partOffsets,
  readYouTubeParts,
  watchUrl,
} from "./youtube";

const ID = "dQw4w9WgXcQ";

describe("parseYouTube", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&list=PL123&index=2`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&feature=share`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abcdef`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    `https://www.youtube.com/embed/${ID}`,
    `youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}  `,
  ])("finds the video in %s", (link) => {
    expect(parseYouTube(link)).toEqual({ id: ID, start: 0 });
  });

  it.each([
    [`https://youtu.be/${ID}?t=90`, 90],
    [`https://www.youtube.com/watch?v=${ID}&t=90s`, 90],
    [`https://www.youtube.com/watch?v=${ID}&t=1m30s`, 90],
    [`https://www.youtube.com/watch?v=${ID}&t=1h2m3s`, 3723],
    [`https://www.youtube.com/embed/${ID}?start=42`, 42],
  ])("keeps the start time of %s", (link, start) => {
    expect(parseYouTube(link)?.start).toBe(start);
  });

  it.each([
    "",
    "not a link",
    "https://vimeo.com/123456",
    `https://notyoutube.com/watch?v=${ID}`,
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/@channel",
    "https://www.youtube.com/playlist?list=PL123",
  ])("rejects %s", (link) => {
    expect(parseYouTube(link)).toBeNull();
  });
});

describe("links", () => {
  it("opens and embeds at the start time", () => {
    const video = { id: ID, start: 90 };
    expect(watchUrl(video)).toBe(`https://www.youtube.com/watch?v=${ID}&t=90s`);
    expect(embedUrl(video)).toContain(`youtube-nocookie.com/embed/${ID}?`);
    expect(embedUrl(video)).toContain("start=90");
  });
});

// Medleys ------------------------------------------------------------------------

const A = "aaaaaaaaaaa";
const B = "bbbbbbbbbbb";
const C = "ccccccccccc";
const link = (id: string, extra = "") => `https://youtu.be/${id}${extra}`;
const part = (url: string, start: number | null, end: number | null, name = "") => ({
  url,
  start,
  end,
  name,
});

describe("readYouTubeParts", () => {
  it("falls back to the single link, keeping its start", () => {
    expect(readYouTubeParts({ youtube_parts: [], youtube_url: link(A, "?t=30") })).toEqual([
      { video: { id: A, start: 30 }, start: 30, end: null, name: "" },
    ]);
    expect(readYouTubeParts({ youtube_url: "" })).toEqual([]);
  });

  it("reads the parts in order; a null start is the link's own", () => {
    const parts = readYouTubeParts({
      youtube_parts: [part(link(A, "?t=5"), null, 272, " Wonderwall "), part(link(B), 152, null)],
      youtube_url: link(A),
    });
    expect(parts.map((p) => [p.video.id, p.start, p.end, p.name])).toEqual([
      [A, 5, 272, "Wonderwall"],
      [B, 152, null, ""],
    ]);
  });

  it("skips broken parts, drops an end before the start, and stops after an open end", () => {
    const parts = readYouTubeParts({
      youtube_parts: [
        part("not a link", 0, 10),
        part(link(A), 50, 20),
        part(link(B), 0, 100),
        "junk",
      ],
    });
    expect(parts.map((p) => [p.video.id, p.end])).toEqual([[A, null]]);
  });
});

describe("the medley timeline", () => {
  // The example from the plan: A to 4:32, then B from 2:32 to 5:00, then C from 0:10.
  const parts = readYouTubeParts({
    youtube_parts: [part(link(A), 0, 272), part(link(B), 152, 300), part(link(C), 10, null)],
  });
  const offsets = partOffsets(parts);

  it("carries each part on from where the one before ended", () => {
    // B's 2:32 is the medley's 4:32; C's 0:10 comes after B's 148 seconds.
    expect(offsets).toEqual([0, 120, 410]);
  });

  it("finds the part playing at a time", () => {
    expect(partAt(parts, offsets, 0)).toBe(0);
    expect(partAt(parts, offsets, 271.9)).toBe(0);
    expect(partAt(parts, offsets, 272)).toBe(1);
    expect(partAt(parts, offsets, 419)).toBe(1);
    expect(partAt(parts, offsets, 420)).toBe(2);
    expect(partAt(parts, offsets, 9999)).toBe(2);
  });

  it("gives a single video its own times", () => {
    const single = readYouTubeParts({ youtube_url: link(A, "?t=30") });
    expect(partOffsets(single)).toEqual([0]);
    expect(partAt(single, [0], 100)).toBe(0);
  });
});

describe("clock times", () => {
  it.each([
    ["4:32", 272],
    ["272", 272],
    [" 0:05 ", 5],
    ["1:02:03", 3723],
    ["2:32.5", 152.5],
  ])("reads %s", (text, seconds) => {
    expect(parseClock(text)).toBe(seconds);
  });

  it.each(["", "4:75", "abc", "4:32:10:1", "-3", "4m32s"])("rejects %j", (text) => {
    expect(parseClock(text)).toBeNull();
  });

  it("writes them", () => {
    expect(formatClock(272)).toBe("4:32");
    expect(formatClock(5.9)).toBe("0:05");
    expect(formatClock(3723)).toBe("1:02:03");
  });
});

/** Stands in for YouTube's IFrame player: one video at a time, a clock moved by hand. */
class FakeYTPlayer {
  static last: FakeYTPlayer;
  videoId: string;
  time: number;
  log: string[] = [];
  readonly events: {
    onReady?: (e: { target: FakeYTPlayer }) => void;
    onStateChange?: (e: { data: number; target: FakeYTPlayer }) => void;
  };

  constructor(
    _slot: unknown,
    options: {
      videoId: string;
      playerVars?: { start?: number };
      events: FakeYTPlayer["events"];
    },
  ) {
    FakeYTPlayer.last = this;
    this.videoId = options.videoId;
    this.time = options.playerVars?.start ?? 0;
    this.events = options.events;
    queueMicrotask(() => this.events.onReady?.({ target: this }));
  }
  private emit(data: number) {
    this.events.onStateChange?.({ data, target: this });
  }
  loadVideoById({ videoId, startSeconds = 0 }: { videoId: string; startSeconds?: number }) {
    this.log.push(`load ${videoId}@${startSeconds}`);
    this.videoId = videoId;
    this.time = startSeconds;
    this.emit(1);
  }
  cueVideoById({ videoId, startSeconds = 0 }: { videoId: string; startSeconds?: number }) {
    this.log.push(`cue ${videoId}@${startSeconds}`);
    this.videoId = videoId;
    this.time = startSeconds;
    this.emit(5);
  }
  seekTo(seconds: number) {
    this.log.push(`seek ${seconds}`);
    this.time = seconds;
  }
  playVideo() {
    this.emit(1);
  }
  pauseVideo() {
    this.emit(2);
  }
  getCurrentTime() {
    return this.time;
  }
  getDuration() {
    return 600;
  }
  getIframe() {
    return null;
  }
  mute() {}
  unMute() {}
  isMuted() {
    return false;
  }
  destroy() {}
}

describe("playing a medley", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { YT: { Player: FakeYTPlayer } });
    vi.stubGlobal("document", { createElement: () => ({}) });
    vi.stubGlobal("location", { origin: "https://example.com" });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function mount(parts: ReturnType<typeof readYouTubeParts>) {
    const events = { parts: [] as number[], ended: 0 };
    let player: YouTubeSyncedPlayer | null = null;
    const dispose = await YouTubeSyncedPlayer.mount(
      { replaceChildren: () => undefined } as unknown as HTMLElement,
      parts,
      false,
      {
        onReady: (p) => (player = p),
        onStateChange: () => undefined,
        onEnd: () => events.ended++,
        onPartChange: (i) => events.parts.push(i),
        onFallback: () => {
          throw new Error("fell back");
        },
      },
    );
    await Promise.resolve();
    return { player: player!, yt: FakeYTPlayer.last, events, dispose };
  }

  const medley = readYouTubeParts({
    youtube_parts: [part(link(A), 0, 272), part(link(B), 152, 300), part(link(C), 10, null)],
  });

  it("stops each part at its end and carries on with the next", async () => {
    const { player, yt, events } = await mount(medley);
    player.play();
    yt.time = 271;
    vi.advanceTimersByTime(250);
    expect(yt.videoId).toBe(A);
    yt.time = 272;
    vi.advanceTimersByTime(250);
    expect(yt.log).toEqual(["load bbbbbbbbbbb@152"]);
    expect(events.parts).toEqual([1]);
    expect(player.currentTime).toBe(272);
    yt.time = 200;
    expect(player.currentTime).toBe(320);
  });

  it("seeks across parts on the medley's timeline", async () => {
    const { player, yt, events } = await mount(medley);
    player.seek(430);
    expect(yt.log).toEqual(["cue ccccccccccc@20"]);
    expect(events.parts).toEqual([2]);
    expect(player.currentTime).toBe(430);
    expect(player.duration).toBe(410 + 600);
    player.seek(100);
    expect(yt.log.at(-1)).toBe("cue aaaaaaaaaaa@100");
    expect(player.duration).toBe(410 + 600);
  });

  it("goes back to the start, paused, after the last part", async () => {
    const { player, yt, events } = await mount(medley);
    player.seek(430);
    player.play();
    yt.events.onStateChange?.({ data: 0, target: yt });
    expect(events.ended).toBe(1);
    expect(player.isPlaying).toBe(false);
    expect(player.currentTime).toBe(0);
  });

  it("seeks within the video when parts share it", async () => {
    const same = readYouTubeParts({
      youtube_parts: [part(link(A), 0, 60), part(link(A), 120, null)],
    });
    const { player, yt } = await mount(same);
    player.play();
    yt.time = 60;
    vi.advanceTimersByTime(250);
    expect(yt.log).toEqual(["seek 120"]);
    expect(player.currentTime).toBe(60);
  });

  it("plays a single video as before", async () => {
    const { player, yt, events } = await mount(readYouTubeParts({ youtube_url: link(A) }));
    player.play();
    yt.time = 500;
    vi.advanceTimersByTime(1000);
    expect(yt.log).toEqual([]);
    expect(player.currentTime).toBe(500);
    expect(player.duration).toBe(600);
    expect(events.parts).toEqual([]);
  });
});
