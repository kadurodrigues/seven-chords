// YouTube links saved on songs, and driving the embedded YouTube IFrame Player API
// so a video can sync and auto-scroll the chord sheet just like an audio file.

import type { TimedPlayer } from "./audioSync";

export interface YouTubeVideo {
  id: string;
  /** Seconds into the video the link starts at (its ?t=), 0 when it has none. */
  start: number;
}

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
]);

/** "90", "90s", "1m30s" or "1h2m3s" as seconds. */
function seconds(t: string | null): number {
  if (!t) return 0;
  if (/^\d+s?$/.test(t)) return parseInt(t, 10);
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (!match) return 0;
  const [, h = "0", m = "0", s = "0"] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/**
 * The video in a YouTube link (watch, youtu.be, Shorts, live, embed or YouTube
 * Music), or null when it isn't one.
 */
export function parseYouTube(link: string): YouTubeVideo | null {
  let url: URL;
  try {
    const text = link.trim();
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (HOSTS.has(host)) {
    const [first, second] = url.pathname.split("/").filter(Boolean);
    if (first === "watch") id = url.searchParams.get("v");
    else if (["shorts", "live", "embed"].includes(first ?? "")) id = second ?? null;
  }
  if (!id || !ID.test(id)) return null;
  return { id, start: seconds(url.searchParams.get("t") ?? url.searchParams.get("start")) };
}

// Medleys: several videos played one after another -------------------------------

/** One video of a song's YouTube recording, ready to play: from `start` to `end`. */
export interface YouTubePart {
  video: YouTubeVideo;
  start: number;
  /** Null plays to the end of the video, which only the last part does. */
  end: number | null;
  name: string;
  /** Its own tempo for the click, in a medley; null: the song's. */
  bpm: number | null;
  /** Where a bar starts in its video, for the click; null: where it starts playing. */
  beatOne: number | null;
}

/**
 * A song's saved YouTube parts (its `youtube_parts`) ready to play, in order. Broken
 * links are skipped, and nothing plays after a part with no end.
 */
export function readYouTubeParts(saved: unknown): YouTubePart[] {
  const rows: unknown[] = Array.isArray(saved) ? saved : [];
  const parts: YouTubePart[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const { url, start, end, name, bpm, beat_one } = row as Record<string, unknown>;
    const video = typeof url === "string" ? parseYouTube(url) : null;
    if (!video) continue;
    const from = typeof start === "number" && start >= 0 ? start : video.start;
    parts.push({
      video,
      start: from,
      end: typeof end === "number" && end > from ? end : null,
      name: typeof name === "string" ? name.trim() : "",
      bpm: typeof bpm === "number" && bpm > 0 ? bpm : null,
      beatOne: typeof beat_one === "number" && beat_one >= 0 ? beat_one : null,
    });
    if (parts.at(-1)!.end === null) break;
  }
  return parts;
}

/**
 * Where each part sits on the song's timeline, as the number to add to a time in its
 * video. The first part keeps its video's own times (so sync marks made before
 * medleys still fit); each next part carries on from where the one before ended.
 */
export function partOffsets(parts: YouTubePart[]): number[] {
  const offsets = [0];
  for (let i = 1; i < parts.length; i++) {
    offsets.push(offsets[i - 1]! + (parts[i - 1]!.end ?? 0) - parts[i]!.start);
  }
  return offsets;
}

/** Which part plays at `time` on the song's timeline. */
export function partAt(parts: YouTubePart[], offsets: number[], time: number): number {
  for (let i = 0; i < parts.length - 1; i++) {
    if (time < offsets[i]! + (parts[i]!.end ?? Infinity)) return i;
  }
  return Math.max(0, parts.length - 1);
}

/** "4:32", "272" or "1:02:03" as seconds; null when it isn't a time. */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(:[0-5]?\d){0,2}(\.\d+)?$/.test(t)) return null;
  return t.split(":").reduce((total, piece) => total * 60 + Number(piece), 0);
}

/** Seconds as "4:32" (or "1:02:03"). */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function thumbnailUrl(video: YouTubeVideo): string {
  return `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
}

export function watchUrl(video: YouTubeVideo): string {
  return `https://www.youtube.com/watch?v=${video.id}${video.start ? `&t=${video.start}s` : ""}`;
}

/** The privacy-enhanced embed: no YouTube cookies until the video is played. */
export function embedUrl(video: YouTubeVideo): string {
  const params = new URLSearchParams({ playsinline: "1", rel: "0", autoplay: "1" });
  if (video.start) params.set("start", String(video.start));
  return `https://www.youtube-nocookie.com/embed/${video.id}?${params}`;
}

// YouTube IFrame Player API -------------------------------------------------------

interface YTPlayerInstance {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getDuration(): number;
  getCurrentTime(): number;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      host?: string;
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
}

type YTWindow = Window & {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
};

let apiPromise: Promise<YTNamespace> | null = null;

/** Loads `https://www.youtube.com/iframe_api` once on demand. */
function loadYouTubeApi(): Promise<YTNamespace> {
  const win = window as YTWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const fail = (reason: Error) => {
      clearTimeout(timer);
      apiPromise = null;
      reject(reason);
    };
    const timer = setTimeout(() => fail(new Error("YouTube player timed out")), 8000);
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      previous?.();
      clearTimeout(timer);
      if (win.YT?.Player) resolve(win.YT);
      else fail(new Error("YouTube player unavailable"));
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => fail(new Error("Couldn't load the YouTube player"));
    document.head.appendChild(script);
  });
  return apiPromise;
}

export interface YouTubePlayerCallbacks {
  onReady: (player: YouTubeSyncedPlayer) => void;
  onStateChange: (playing: boolean) => void;
  onEnd: () => void;
  /** A medley moved to another of its parts (by playing on or seeking). */
  onPartChange?: (index: number) => void;
  /** Called if the IFrame API is blocked or the video refuses embedding. */
  onFallback: () => void;
}

/** How often a playing part is checked for having reached its end time. */
const END_CHECK_MS = 200;

/**
 * Wraps a `YT.Player` instance behind `TimedPlayer` for `useAudioFollow`. It plays
 * the song's parts one after another in the one player, with times on the song's
 * timeline (see `partOffsets`); a song with a single video plays just that.
 */
export class YouTubeSyncedPlayer implements TimedPlayer {
  private readonly yt: YTPlayerInstance;
  private readonly parts: YouTubePart[];
  private readonly offsets: number[];
  private readonly callbacks: YouTubePlayerCallbacks;
  private playing = false;
  private index = 0;
  /** The video in the player, which consecutive parts may share. */
  private loadedId: string;
  /** While another video loads: where in it it will start, as its time isn't known yet. */
  private loadingAt: number | null = null;
  /** How long the last part's video is, once it has been loaded (for an open end). */
  private lastVideoLength = 0;

  private constructor(
    yt: YTPlayerInstance,
    parts: YouTubePart[],
    callbacks: YouTubePlayerCallbacks,
  ) {
    this.yt = yt;
    this.parts = parts;
    this.offsets = partOffsets(parts);
    this.callbacks = callbacks;
    this.loadedId = parts[0]!.video.id;
  }

  static async mount(
    container: HTMLElement,
    parts: YouTubePart[],
    autoplay: boolean,
    callbacks: YouTubePlayerCallbacks,
  ): Promise<() => void> {
    let disposed = false;
    let instance: YouTubeSyncedPlayer | null = null;
    let raw: YTPlayerInstance | null = null;
    const first = parts[0];
    const timer = setInterval(() => instance?.checkEnd(), END_CHECK_MS);

    try {
      if (!first) throw new Error("No video");
      const YT = await loadYouTubeApi();
      if (disposed) return () => undefined;

      const slot = document.createElement("div");
      container.replaceChildren(slot);

      raw = new YT.Player(slot, {
        host: "https://www.youtube-nocookie.com",
        videoId: first.video.id,
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          rel: 0,
          autoplay: autoplay ? 1 : 0,
          origin: location.origin,
          ...(first.start > 0 && { start: Math.floor(first.start) }),
        },
        events: {
          onReady: ({ target }) => {
            if (disposed) {
              target.destroy();
              return;
            }
            const iframe = target.getIframe?.();
            if (iframe) {
              iframe.className = "block h-full w-full";
              iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
              iframe.referrerPolicy = "strict-origin-when-cross-origin";
            }
            instance = new YouTubeSyncedPlayer(target, parts, callbacks);
            callbacks.onReady(instance);
          },
          onStateChange: ({ data }) => {
            if (!disposed) instance?.stateChanged(data);
          },
          onError: () => {
            if (!disposed) callbacks.onFallback();
          },
        },
      });
    } catch {
      if (!disposed) callbacks.onFallback();
    }

    return () => {
      disposed = true;
      clearInterval(timer);
      instance = null;
      try {
        raw?.destroy();
      } catch {
        // Already removed with its container.
      }
    };
  }

  /** The part playing, counting from 0. */
  get part(): number {
    return this.index;
  }

  get duration(): number {
    const last = this.parts.length - 1;
    if (this.index === last && this.loadingAt === null) {
      this.lastVideoLength = this.yt.getDuration?.() || this.lastVideoLength;
    }
    return Math.max(0, this.offsets[last]! + (this.parts[last]!.end ?? this.lastVideoLength));
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTime(): number {
    const inVideo = this.loadingAt ?? this.yt.getCurrentTime?.() ?? 0;
    return Math.max(0, this.offsets[this.index]! + inVideo);
  }

  get muted(): boolean {
    return Boolean(this.yt.isMuted?.());
  }

  setMuted(muted: boolean) {
    if (muted) this.yt.mute();
    else this.yt.unMute();
  }

  play() {
    this.playing = true;
    this.yt.playVideo();
  }

  pause() {
    this.playing = false;
    this.yt.pauseVideo();
  }

  seek(seconds: number) {
    const target = partAt(this.parts, this.offsets, seconds);
    const inVideo = Math.max(this.parts[target]!.start, seconds - this.offsets[target]!);
    this.goTo(target, inVideo, this.playing);
  }

  private stateChanged(state: number) {
    // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 5 = CUED
    if (state === 1) {
      this.loadingAt = null;
      this.playing = true;
      this.callbacks.onStateChange(true);
    } else if (state === 2 || state === 5) {
      if (state === 5) this.loadingAt = null;
      this.playing = false;
      this.callbacks.onStateChange(false);
    } else if (state === 0) {
      // The video ran out before the part's end time (or the part has none).
      this.next();
    }
  }

  /** A part with an end time stops there and the next one carries on. */
  private checkEnd() {
    if (!this.playing || this.loadingAt !== null) return;
    const end = this.parts[this.index]!.end;
    if (end !== null && (this.yt.getCurrentTime?.() ?? 0) >= end) this.next();
  }

  private next() {
    if (this.index < this.parts.length - 1) {
      this.goTo(this.index + 1, this.parts[this.index + 1]!.start, true);
      return;
    }
    // The end of the song: back to its start, paused, as a single video always did.
    this.goTo(0, this.parts[0]!.start, false);
    this.playing = false;
    this.yt.pauseVideo();
    this.callbacks.onStateChange(false);
    this.callbacks.onEnd();
  }

  private goTo(index: number, inVideo: number, play: boolean) {
    const part = this.parts[index]!;
    if (index !== this.index) {
      this.index = index;
      this.callbacks.onPartChange?.(index);
    }
    if (part.video.id === this.loadedId) {
      this.yt.seekTo(inVideo, true);
      if (play) this.yt.playVideo();
      return;
    }
    this.loadedId = part.video.id;
    this.loadingAt = inVideo;
    if (play) this.yt.loadVideoById({ videoId: part.video.id, startSeconds: inVideo });
    else this.yt.cueVideoById({ videoId: part.video.id, startSeconds: inVideo });
  }
}
