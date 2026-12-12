// Accent themes: same dark base, one muted accent each (saturated accents
// vibrate on near-black). Dark text on every accent, all above 4.5:1 contrast.
// Chosen in Profile > Settings, saved on the phone.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AccentTheme = { id: string; name: { ro: string; en: string }; accent: string; onAccent: string };

export const THEMES: AccentTheme[] = [
  { id: "mono", name: { ro: "Monocrom", en: "Monochrome" }, accent: "#E4E4E7", onAccent: "#09090B" },
  { id: "blue", name: { ro: "Albastru", en: "Blue" }, accent: "#7C95E8", onAccent: "#09090B" },
  { id: "mint", name: { ro: "Mentă", en: "Mint" }, accent: "#5EC4B0", onAccent: "#09090B" },
  { id: "coral", name: { ro: "Coral", en: "Coral" }, accent: "#E8806B", onAccent: "#09090B" },
  { id: "amber", name: { ro: "Chihlimbar", en: "Amber" }, accent: "#E3AF35", onAccent: "#09090B" },
];

const KEY = "truegc.theme";
const DEFAULT = THEMES[1]!;

type State = { theme: AccentTheme; setTheme: (id: string) => void };
const Ctx = createContext<State>({ theme: DEFAULT, setTheme: () => {} });

export function AccentProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AccentTheme>(DEFAULT);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((id) => {
        const t = THEMES.find((x) => x.id === id);
        if (t) setThemeState(t);
      })
      .catch(() => {});
  }, []);

  const setTheme = (id: string) => {
    const t = THEMES.find((x) => x.id === id);
    if (!t) return;
    setThemeState(t);
    AsyncStorage.setItem(KEY, id).catch(() => {});
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

/** The current accent: { accent, onAccent }. */
export const useAccent = () => useContext(Ctx).theme;
export const useThemeChoice = () => useContext(Ctx);
