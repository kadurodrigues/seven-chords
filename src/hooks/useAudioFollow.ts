import { useEffect, useRef, type RefObject } from "react";

import { syncedPosition, type AudioLink, type SyncPoint } from "@/lib/audioSync";

/** How far down the screen the line being played sits, so what's next is in view. */
const READING_LINE = 0.3;
/** After scrolling by hand, how long the page is left alone before it follows again. */
const HAND_PAUSE_MS = 3000;
/** How long inertial touch scrolling after lifting a finger keeps extending the hand pause. */
const MOMENTUM_MS = 1200;
/** How quickly the page catches up with where the audio is: higher is snappier. */
const CATCH_UP = 4;
/** How far the highlight reaches past a line's top and bottom, in pixels. */
const HIGHLIGHT_PAD = 4;

const PEDAL_SCROLL_KEYS = new Set([
  "ArrowDown",
  "PageDown",
  "ArrowRight",
  "ArrowUp",
  "PageUp",
  "ArrowLeft",
  "Home",
  "End",
]);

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
 * moving the audio's position slider (or tapping a marked line) moves the page too.
 *
 * Manual scrolling is detected from real input events rather than comparing
 * `window.scrollY` between frames: on mobile Chrome, dynamic address-bar resizing
 * and scroll anchoring shift `scrollY` on their own and would otherwise trap
 * auto-scroll in repeated hand-scroll pauses.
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
  const player = link?.player ?? null;
  const highlighting = highlight && points.length > 0;

  useEffect(() => {
    if (!player || (!scroll && !highlighting)) return;
    const band = marker.current;
    let frame = 0;
    let last = performance.now();
    /** The audio's position, smoothed: players report it in coarse steps (~0.1–0.25 s). */
    let clock = player.currentTime;
    /** Where the page was put last, unrounded so slow verses never lose sub-pixel steps. */
    let position = window.scrollY;
    let pausedUntil = 0;
    let gestureUntil = 0;
    let touching = false;
    let swiping = false;
    let touchStartY = 0;
    let touchIgnored = false;
    let draggingScrollbar = false;
    let wasPlaying = false;
    /** While paused: the position last followed, and until when the page glides to it. */
    let followed = clock;
    let settleUntil = 0;
    /** Where the highlight was put, so it's only touched when the line changes. */
    let shown = "";

    const debug = followDebug();
    const pauseForHand = (at = performance.now(), cause = "") => {
      if (debug) debug.pause(cause);
      pausedUntil = at + HAND_PAUSE_MS;
      position = window.scrollY;
    };

    const inChromeOverlay = (target: EventTarget | null): boolean =>
      target instanceof Element &&
      Boolean(target.closest('[role="dialog"], [role="menu"], nav, aside'));

    const onTouchStart = (event: TouchEvent) => {
      touching = true;
      swiping = false;
      touchIgnored = inChromeOverlay(event.target);
      touchStartY = event.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (touchIgnored) return;
      const y = event.touches[0]?.clientY ?? touchStartY;
      if (!swiping && Math.abs(y - touchStartY) <= 6) return;
      swiping = true;
      const now = performance.now();
      gestureUntil = now + MOMENTUM_MS;
      pauseForHand(now, "touchmove");
    };
    const onTouchEnd = () => {
      if (swiping) gestureUntil = performance.now() + MOMENTUM_MS;
      touching = false;
      swiping = false;
    };
    const onWheel = (event: WheelEvent) => {
      if (inChromeOverlay(event.target)) return;
      const now = performance.now();
      gestureUntil = now + 600;
      pauseForHand(now, "wheel");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      if (!PEDAL_SCROLL_KEYS.has(event.key)) return;
      const now = performance.now();
      gestureUntil = now + 700;
      pauseForHand(now, `key ${event.key}`);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.clientX >= document.documentElement.clientWidth) {
        draggingScrollbar = true;
        pauseForHand(undefined, "scrollbar");
      }
    };
    const onPointerUp = () => {
      draggingScrollbar = false;
    };
    const onScroll = () => {
      const now = performance.now();
      if (swiping || draggingScrollbar || now < gestureUntil)
        pauseForHand(
          now,
          swiping ? "scroll+swipe" : draggingScrollbar ? "scroll+bar" : "scroll+momentum",
        );
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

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
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      const root = sheet.current;
      // The player's own state, which changes at once when the audio ends and rewinds.
      const playing = player.isPlaying;
      if (!root) return;

      const reported = player.currentTime;
      const jumped = Math.abs(reported - clock) >= 0.5;
      if (playing && !jumped) clock += dt + (reported - clock) * 0.05;
      else clock = reported;

      // Seeking explicitly (via the slider or tapping a marked line) overrides any hand pause.
      if (jumped && reported > 0) {
        pausedUntil = 0;
        gestureUntil = 0;
      }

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
      const report = (state: string, target?: number) =>
        debug?.frame(now, {
          state,
          playing,
          clock,
          duration: player.duration,
          y,
          target,
          position,
          pausedFor: pausedUntil - now,
          gestureFor: gestureUntil - now,
          touching,
          swiping,
          touchIgnored,
        });
      if (!scroll) return report("scroll off");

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
          position = window.scrollY;
          return report("audio paused");
        }
      }
      if (now < pausedUntil) {
        position = window.scrollY;
        return report("hand pause");
      }

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const target = Math.min(maxScroll, Math.max(0, y - window.innerHeight * READING_LINE));
      position += (target - position) * (1 - Math.exp(-dt * CATCH_UP));
      const before = window.scrollY;
      window.scrollTo(0, position);
      debug?.scrolled(before, window.scrollY);
      report("following", target);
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
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("scroll", onScroll);
      if (band) band.style.opacity = "0";
      debug?.remove();
    };
  }, [scroll, highlighting, player, sheet, marker]);
}

function pageBottom(element: HTMLElement): number {
  return element.getBoundingClientRect().bottom + window.scrollY;
}

// --- Temporary diagnostics (remove once iPhone following is fixed) ---------------
// Open a song with ?debug=follow to show a panel of what following wants and what
// the browser does; ?debug=off hides it again. Remembered on the device until ?debug=off.

interface DebugFrame {
  state: string;
  playing: boolean;
  clock: number;
  duration: number;
  y: number;
  target?: number;
  position: number;
  pausedFor: number;
  gestureFor: number;
  touching: boolean;
  swiping: boolean;
  touchIgnored: boolean;
}

let debugOn = false;

/** Reads ?debug=follow / ?debug=off when the app starts, on whichever page it opens. */
export function rememberFollowDebug() {
  const flag = new URLSearchParams(location.search).get("debug");
  try {
    if (flag === "follow") localStorage.setItem("debugFollow", "1");
    if (flag === "off") localStorage.removeItem("debugFollow");
    debugOn = localStorage.getItem("debugFollow") === "1";
  } catch {
    debugOn = flag === "follow";
  }
}

function followDebug() {
  if (!debugOn) return null;

  const panel = document.createElement("pre");
  panel.style.cssText =
    "position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top) + 76px);z-index:9999;" +
    "margin:0;padding:8px;border-radius:8px;background:rgba(0,0,0,.82);color:#7fff7f;" +
    "font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap;pointer-events:none";
  document.body.appendChild(panel);

  const started = performance.now();
  let frames = 0;
  let scrollCalls = 0;
  let moved = 0;
  let stuck = 0;
  let pauses = 0;
  let lastPause = "-";
  let lastDelta = 0;
  let lastDraw = 0;
  const states: Record<string, number> = {};
  const n = (v: number | undefined, digits = 1) =>
    v === undefined || !Number.isFinite(v) ? String(v) : v.toFixed(digits);

  return {
    pause(cause: string) {
      pauses++;
      lastPause = `${cause} @${n((performance.now() - started) / 1000)}s`;
    },
    scrolled(before: number, after: number) {
      scrollCalls++;
      lastDelta = after - before;
      if (after !== before) moved++;
      else stuck++;
    },
    frame(now: number, f: DebugFrame) {
      frames++;
      states[f.state] = (states[f.state] ?? 0) + 1;
      if (now - lastDraw < 250) return;
      lastDraw = now;
      const doc = document.documentElement;
      panel.textContent = [
        `state ${f.state}   playing ${f.playing}`,
        `clock ${n(f.clock, 2)} / ${n(f.duration)}`,
        `wanted y ${n(f.y)}  target ${n(f.target)}  position ${n(f.position, 2)}`,
        `scrollY ${n(window.scrollY, 2)}  max ${n(doc.scrollHeight - window.innerHeight)}`,
        `innerH ${window.innerHeight}  visualVP ${n(window.visualViewport?.height)} @${n(window.visualViewport?.offsetTop)}`,
        `scrollTo calls ${scrollCalls}  moved ${moved}  no-op ${stuck}  lastΔ ${n(lastDelta, 2)}`,
        `hand pause ${n(Math.max(0, f.pausedFor) / 1000)}s  gesture ${n(Math.max(0, f.gestureFor) / 1000)}s`,
        `pauses ${pauses}  last ${lastPause}`,
        `touching ${f.touching}  swiping ${f.swiping}  ignored ${f.touchIgnored}`,
        `frames ${frames}  ${Object.entries(states)
          .map(([k, v]) => `${k}:${v}`)
          .join("  ")}`,
        `scroller ${document.scrollingElement?.tagName}  ${navigator.userAgent.match(/(CriOS|Version|Chrome)\/[\d.]+/)?.[0] ?? ""}`,
      ].join("\n");
    },
    remove() {
      panel.remove();
    },
  };
}
