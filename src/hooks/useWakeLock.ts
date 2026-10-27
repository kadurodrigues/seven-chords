import { useEffect } from "react";

/**
 * Keeps the screen on while the component is mounted. Browsers drop the lock
 * whenever the page is hidden, so it is requested again when the page returns.
 * Needs HTTPS (or localhost); elsewhere it quietly does nothing.
 */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let active = true;

    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (active) lock = sentinel;
        else void sentinel.release();
      } catch {
        // Denied, e.g. low battery mode.
      }
    };

    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}
