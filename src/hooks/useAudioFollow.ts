import { useEffect, useRef, type RefObject } from "react";

import type { AudioLink } from "@/components/AudioPlayer";
import { syncedPosition, type SyncPoint } from "@/lib/audioSync";

/** How far down the screen the line being played sits, so what's next is in view. */
const READING_LINE = 0.3;
/** After scrolling by hand, how long the page is left alone before it follows again. */
const HAND_PAUSE_MS = 3000;
/** How quickly the page catches up with where the audio is: higher is snappier. */
const CATCH_UP = 4;
/** How far the highlight reaches past a line's top and bottom, in pixels. */
const HIGHLIGHT_PAD = 4;

interface Options {
  /** Scroll the page along with the audio. */
  scroll: boolean;
  /** Move `marker` onto the line being played. Only with marks, as without them it'd be a guess. */
  highlight: boolean;
  points: SyncPoint[];
  /** Wraps the song sheet, whose lines carry data-line. */
  sheet: RefObject<HTMLElement | null>;
  /** The highlight: positioned absolutely inside `sheet`, hidden until there's a line. */
  marker: RefObject<HTMLElement | null>;
}

/**
 * Follows the recording on the page, using the song's sync marks (see lib/audioSync).
 *
 * Scrolling: the page moves along with the audio. Scrolling by hand, with a finger,
 * wheel, keys or a pedal, pauses following for a moment; it then glides back to
 * where the audio is. While the audio is paused the page is left alone, except that
 * moving the audio's position slider moves the page there too.
 *
 * Highlighting: a band behind the line being played, which glides to the next line.
 */
export function useAudioFollow(
  link: AudioLink | null,
  { scroll, highlight, points, sheet, marker }: Options,
) {
  // Read each frame, so new marks don't restart the loop.
  const latest = useRef(points);
  useEffect(() => {
    latest.current = points;
  }, [points]);
  const player = link?.player;
  const highlighting = highlight && points.length > 0;

  useEffect(() => {
    if (!player || (!scroll && !highlighting)) return;
    const band = marker.current;
    let frame = 0;
    let last = performance.now();
    /** The audio's position, smoothed: the player reports it in steps of about 0.1 s. */
    let clock = player.currentTime;
    /** Where the page was put last, unrounded, and where the browser put it. */
    let position = window.scrollY;
    let placed = window.scrollY;
    let pausedUntil = 0;
    let touching = false;
    let wasPlaying = false;
    /** While paused: the position last followed, and until when the page glides to it. */
    let followed = clock;
    let settleUntil = 0;
    /** Where the highlight was put, so it's only touched when the line changes. */
    let shown = "";

    const onTouchStart = () => (touching = true);
    const onTouchEnd = () => (touching = false);
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    const lineTop = (line: number): number => {
      const root = sheet.current!;
      // In lyric mode some lines aren't shown: use the next one that is.
      let element = root.querySelector<HTMLElement>(`[data-line="${line}"]`);
      if (!element)
        element =
          [...root.querySelectorAll<HTMLElement>("[data-line]")].find(
            (e) => Number(e.dataset.line) > line,
          ) ?? null;
      if (!element) return pageBottom(root);
      return element.getBoundingClientRect().top + window.scrollY;
    };

    /** Puts the highlight on the last line starting at or above `y`, skipping blank ones. */
    const place = (root: HTMLElement, y: number) => {
      if (!band) return;
      const origin = root.getBoundingClientRect();
      let current: DOMRect | null = null;
      for (const line of root.querySelectorAll<HTMLElement>("[data-line]")) {
        const rect = line.getBoundingClientRect();
        if (rect.top + window.scrollY > y + 1) break;
        if (rect.height > 0 && line.textContent?.trim()) current = rect;
      }
      const next = current
        ? `${current.top - origin.top - HIGHLIGHT_PAD}:${current.height + HIGHLIGHT_PAD * 2}`
        : "";
      if (next === shown) return;
      const appearing = !shown;
      shown = next;
      if (!current) {
        band.style.opacity = "0";
        return;
      }
      const [top, height] = next.split(":");
      // Appearing: straight onto its line, then fade in, rather than sliding from the top.
      if (appearing) band.style.transitionProperty = "opacity";
      band.style.transform = `translateY(${top}px)`;
      band.style.height = `${height}px`;
      band.style.opacity = "1";
      if (appearing)
        requestAnimationFrame(() => {
          band.style.transitionProperty = "";
        });
    };

    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const root = sheet.current;
      // The player's own state, which changes at once when the audio ends and rewinds.
      const playing = player.isPlaying;
      if (!root) return;

      const reported = player.currentTime;
      if (playing && Math.abs(reported - clock) < 0.5) clock += dt + (reported - clock) * 0.05;
      else clock = reported;

      const sheetTop = root.getBoundingClientRect().top + window.scrollY;
      const y = syncedPosition(
        clock,
        player.duration,
        latest.current,
        lineTop,
        sheetTop,
        pageBottom(root),
      );
      // At the very start the band would sit on the first line before the song is
      // under way; it shows once the audio has played or been moved.
      if (highlighting) place(root, clock > 0 ? y : -Infinity);
      if (!scroll) return;

      // Scrolled by something else (a hand, a pedal): leave the page alone a while.
      if (Math.abs(window.scrollY - placed) > 2) {
        pausedUntil = now + HAND_PAUSE_MS;
        position = placed = window.scrollY;
      }
      if (touching && pausedUntil > now) pausedUntil = now + HAND_PAUSE_MS;

      if (playing) {
        wasPlaying = true;
        followed = clock;
      } else {
        // Stopping, or reaching the end (which rewinds), leaves the page where it is;
        // moving the slider while paused moves the page there.
        if (wasPlaying) followed = clock;
        wasPlaying = false;
        if (Math.abs(clock - followed) > 0.05) {
          settleUntil = now + 1500;
          pausedUntil = 0;
        }
        followed = clock;
        if (now >= settleUntil) {
          position = placed = window.scrollY;
          return;
        }
      }
      if (now < pausedUntil) return;

      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const target = Math.min(maxScroll, Math.max(0, y - window.innerHeight * READING_LINE));
      position += (target - position) * (1 - Math.exp(-dt * CATCH_UP));
      window.scrollTo(0, position);
      placed = window.scrollY;
    };

    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      if (band) band.style.opacity = "0";
    };
  }, [scroll, highlighting, player, sheet, marker]);
}

function pageBottom(element: HTMLElement): number {
  return element.getBoundingClientRect().bottom + window.scrollY;
}
