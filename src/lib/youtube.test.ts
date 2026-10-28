import { describe, expect, it } from "vitest";

import { embedUrl, parseYouTube, watchUrl } from "./youtube";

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
