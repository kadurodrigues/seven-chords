/**
 * A sign-in on someone else's device ("This isn't my device") is kept in
 * sessionStorage instead of localStorage, together with its saved songs: closing
 * the browser forgets both, and it ends on its own after a few hours anyway (a
 * browser that restores its tabs can keep sessionStorage alive). Your own devices
 * keep using localStorage, so they stay signed in and work offline.
 */

const KEY = "seven-chords:borrowed-until";

/** How long a sign-in on a borrowed device lasts at most. */
export const BORROWED_HOURS = 8;

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** When this tab's borrowed sign-in ends, or null on your own device. */
export function borrowedUntil(): number | null {
  const until = Number(read(sessionStorage, KEY));
  return until > 0 ? until : null;
}

export function isBorrowed(): boolean {
  const until = borrowedUntil();
  return until !== null && until > Date.now();
}

/** Called just before signing in with "This isn't my device" ticked. */
export function startBorrowed() {
  try {
    sessionStorage.setItem(KEY, String(Date.now() + BORROWED_HOURS * 60 * 60 * 1000));
  } catch {
    // Without sessionStorage the sign-in falls back to a normal one.
  }
}

/** Forgets the borrowed sign-in and everything it kept in this tab. */
export function endBorrowed() {
  try {
    sessionStorage.clear();
  } catch {
    // Nothing was stored.
  }
}

// An expired borrowed sign-in leaves nothing behind for the next person.
if (borrowedUntil() !== null && !isBorrowed()) endBorrowed();

/**
 * Storage for the session and the cached library: this tab's sessionStorage while
 * borrowed, localStorage otherwise. Decided on every call, so starting or ending a
 * borrowed sign-in takes effect without a reload.
 */
export const deviceStorage = {
  getItem: (key: string) => read(isBorrowed() ? sessionStorage : localStorage, key),
  setItem: (key: string, value: string) => {
    try {
      (isBorrowed() ? sessionStorage : localStorage).setItem(key, value);
    } catch {
      // Full or blocked storage: the app still works, it just won't remember.
    }
  },
  removeItem: (key: string) => {
    try {
      (isBorrowed() ? sessionStorage : localStorage).removeItem(key);
    } catch {
      // Nothing to remove.
    }
  },
};
