// Black and white app: the "accent" is plain white with black text on it.
// Kept as a hook so screens do not hard-code it.
import type { ReactNode } from "react";

const MONO = { accent: "#FAFAFA", onAccent: "#09090B" };

export function AccentProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export const useAccent = () => MONO;
