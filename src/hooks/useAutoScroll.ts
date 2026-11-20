import { useEffect } from "react";

/** Pixels per second for each speed step. */
export const SCROLL_SPEEDS = [6, 9, 12, 16, 20, 25, 30, 40, 50, 65];

const SCROLL_KEYS = new Set([
  "ArrowDown",
  "PageDown",
  "ArrowRight",
  "ArrowUp",
  "PageUp",
  "ArrowLeft",
  "Home",
  "End",
]);

/**
 * Scrolls the page while `playing`, calling `onEnd` at the bottom. Position is kept
 * as an unrounded float and applied with `scrollTo` (rather than `scrollBy(0, 1)`,
 * which loses fractional device-pixel rounding on high-DPI mobile Chrome), while
 * re-anchoring to `window.scrollY` whenever the user scrolls by hand.
 */
export function useAutoScroll(playing: boolean, speed: number, onEnd: () => void) {
  useEffect(() => {
    if (!playing) return;
    const pxPerSecond = SCROLL_SPEEDS[speed - 1] ?? SCROLL_SPEEDS[0];
    let frame = 0;
    let last = performance.now();
    let position = window.scrollY;
    let handUntil = 0;
    let touching = false;

    const onTouchStart = () => {
      touching = true;
    };
    const onTouchMove = () => {
      handUntil = performance.now() + 1000;
      position = window.scrollY;
    };
    const onTouchEnd = () => {
      touching = false;
    };
    const onWheel = () => {
      handUntil = performance.now() + 400;
      position = window.scrollY;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(event.key)) return;
      handUntil = performance.now() + 700;
      position = window.scrollY;
    };
    const onScroll = () => {
      if (touching || performance.now() < handUntil) position = window.scrollY;
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });

    const step = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;

      if (touching || now < handUntil) {
        position = window.scrollY;
        frame = requestAnimationFrame(step);
        return;
      }

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (maxScroll <= 0) {
        onEnd();
        return;
      }
      position = Math.min(maxScroll, position + dt * pxPerSecond);
      window.scrollTo(0, position);

      if (position >= maxScroll - 0.5) onEnd();
      else frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, [playing, speed, onEnd]);
}
