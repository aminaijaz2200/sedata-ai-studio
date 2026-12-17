import { useEffect, useMemo, type ReactNode } from "react";

import { ThemeContext, type ThemeContextValue } from "@/hooks/use-theme";
import { applyTheme } from "@/lib/theme";

/**
 * The app uses the light theme only. This keeps the same context shape the rest of the app reads
 * (the workflow canvases ask for the resolved theme), but the value never changes and a dark choice
 * saved earlier in this browser is ignored.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    applyTheme("light");
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme: "light", resolvedTheme: "light", setTheme: () => {} }),
    [],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
