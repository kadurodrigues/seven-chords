// YouTube links saved on songs, for the recording player on the song screen.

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
