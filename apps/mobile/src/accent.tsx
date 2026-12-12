// Black and white app with one festival accent, only on actions, states and
// the icons that explain the flow. Switch with ACCENT below.
import type { ReactNode } from "react";

const ACCENTS = {
  pink: { accent: "#FF4FA3", onAccent: "#09090B" }, // hot festival pink
  green: { accent: "#3DDC84", onAccent: "#09090B" }, // summer beach green
};
const ACCENT: keyof typeof ACCENTS = "pink";

export function AccentProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export const useAccent = () => ACCENTS[ACCENT];

/** Accent at low opacity, for the circle behind an icon. */
export const tint = (hex: string, alpha = 0.16) =>
  `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
