import { useEffect, useState } from "react";

/** State remembered in this browser, for per-device preferences like font size. */
export function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? initial : (JSON.parse(stored) as T);
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private mode or storage full: the preference just isn't remembered.
    }
  }, [key, value]);

  return [value, setValue] as const;
}
