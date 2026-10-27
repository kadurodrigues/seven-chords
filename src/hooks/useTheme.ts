import { useEffect } from "react";

import { useStoredState } from "./useStoredState";

export function useTheme() {
  const [theme, setTheme] = useStoredState<"light" | "dark">(
    "theme",
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggle = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  return { theme, toggle };
}
