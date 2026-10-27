import { useEffect } from "react";

/** Pixels per second for each speed step. */
export const SCROLL_SPEEDS = [6, 9, 12, 16, 20, 25, 30, 40, 50, 65];

/**
 * Scrolls the page while `playing`, calling `onEnd` at the bottom. It moves from
 * wherever the page currently is, so scrolling by hand mid-song just works.
 */
export function useAutoScroll(playing: boolean, speed: number, onEnd: () => void) {
  useEffect(() => {
    if (!playing) return;
    const pxPerSecond = SCROLL_SPEEDS[speed - 1] ?? SCROLL_SPEEDS[0];
    let frame = 0;
    let last = performance.now();
    // Sub-pixel steps would be rounded away, so they accumulate until whole.
    let carry = 0;

    const step = (now: number) => {
      carry += ((now - last) / 1000) * pxPerSecond;
      last = now;
      const whole = Math.floor(carry);
      if (whole > 0) {
        carry -= whole;
        window.scrollBy(0, whole);
      }
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
      if (atBottom) onEnd();
      else frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, onEnd]);
}
