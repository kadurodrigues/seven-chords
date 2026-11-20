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
  /** Called if the IFrame API is blocked or the video refuses embedding. */
  onFallback: () => void;
}

/** Wraps a `YT.Player` instance behind `TimedPlayer` for `useAudioFollow`. */
export class YouTubeSyncedPlayer implements TimedPlayer {
  private readonly yt: YTPlayerInstance;
  private playing = false;

  private constructor(yt: YTPlayerInstance) {
    this.yt = yt;
  }

  static async mount(
    container: HTMLElement,
    video: YouTubeVideo,
    autoplay: boolean,
    callbacks: YouTubePlayerCallbacks,
  ): Promise<() => void> {
    let disposed = false;
    let instance: YouTubeSyncedPlayer | null = null;
    let raw: YTPlayerInstance | null = null;

    try {
      const YT = await loadYouTubeApi();
      if (disposed) return () => undefined;

      const slot = document.createElement("div");
      container.replaceChildren(slot);

      raw = new YT.Player(slot, {
        host: "https://www.youtube-nocookie.com",
        videoId: video.id,
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          rel: 0,
          autoplay: autoplay ? 1 : 0,
          origin: location.origin,
          ...(video.start > 0 && { start: video.start }),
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
            instance = new YouTubeSyncedPlayer(target);
            callbacks.onReady(instance);
          },
          onStateChange: ({ data, target }) => {
            if (disposed || !instance) return;
            // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 5 = CUED
            if (data === 1) {
              instance.playing = true;
              callbacks.onStateChange(true);
            } else if (data === 2 || data === 5) {
              instance.playing = false;
              callbacks.onStateChange(false);
            } else if (data === 0) {
              instance.playing = false;
              target.seekTo(video.start, true);
              target.pauseVideo();
              callbacks.onEnd();
            }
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
      instance = null;
      try {
        raw?.destroy();
      } catch {
        // Already removed with its container.
      }
    };
  }

  get duration(): number {
    return Math.max(0, this.yt.getDuration?.() ?? 0);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTime(): number {
    return Math.max(0, this.yt.getCurrentTime?.() ?? 0);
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
    this.yt.seekTo(Math.max(0, seconds), true);
  }
}
