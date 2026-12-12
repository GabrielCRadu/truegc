// Black and white app with one festival accent: the orange from the design
// doc. Only on actions and states (Join, active tab, record, progress, In feed).
// Kept as a hook so screens do not hard-code it.
import type { ReactNode } from "react";

const MONO = { accent: "#FF7A1A", onAccent: "#09090B" };

export function AccentProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export const useAccent = () => MONO;
