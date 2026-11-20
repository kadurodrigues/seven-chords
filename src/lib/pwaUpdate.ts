// Applies new service worker builds cleanly on phones and tablets without
// interrupting a song mid-performance or an unsaved edit in the song editor.

import { registerSW } from "virtual:pwa-register";

let waitingReload = false;
let refreshing = false;

export function isBusyScreen(pathname = location.pathname): boolean {
  return /^\/(songs\/|setlists\/[^/]+\/play\/)/.test(pathname);
}

export function applyPendingUpdateIfIdle(pathname = location.pathname) {
  if (!waitingReload || refreshing || isBusyScreen(pathname)) return;
  refreshing = true;
  location.reload();
}

export function initServiceWorkerUpdates() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || refreshing) return;
    waitingReload = true;
    applyPendingUpdateIfIdle();
  });

  registerSW({
    immediate: true,
    onRegisteredSW(_, registration) {
      if (!registration) return;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void registration.update();
      });
    },
  });
}
