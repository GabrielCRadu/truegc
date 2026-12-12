// Video fonts and styles. The app itself stays monochrome: these colours and
// fonts only appear in the organiser's videos.
import type { TransitionKind } from "@truegc/contracts";

const G = "https://fonts.gstatic.com/s/";

/** `url` is null for fonts the render machine has installed. Google Fonts (OFL). */
export const FONTS: { name: string; url: string | null }[] = [
  { name: "Arial", url: null },
  { name: "Georgia", url: null },
  { name: "Inter", url: `${G}inter/v21/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuDyYMZg.ttf` },
  { name: "Montserrat", url: `${G}montserrat/v31/JTUHjIg1_i6t8kCHKm4532VJOt5-QNFgpCvr70w-.ttf` },
  { name: "Poppins", url: `${G}poppins/v24/pxiByp8kv8JHgFVrLDD4V1s.ttf` },
  { name: "Sora", url: `${G}sora/v17/xMQOuFFYT72X5wkB_18qmnndmSfSmX-K.ttf` },
  { name: "Anton", url: `${G}anton/v27/1Ptgg87LROyAm0K0.ttf` },
  { name: "Bebas Neue", url: `${G}bebasneue/v16/JTUSjIg69CK48gW7PXooxW4.ttf` },
  { name: "Archivo Black", url: `${G}archivoblack/v23/HTxqL289NzCGg4MzN6KJ7eW6OYs.ttf` },
  { name: "Playfair Display", url: `${G}playfairdisplay/v40/nuFvD-vYSZviVYUb_rj3ij__anPXJzDwcbmjWBN2PKfFukDQ.ttf` },
  { name: "DM Serif Display", url: `${G}dmserifdisplay/v17/-nFnOHM81r4j6k0gjAW3mujVU2B2K_c.ttf` },
];

export const fontUrl = (name: string) => FONTS.find((f) => f.name === name)?.url ?? null;

export interface Style {
  name: string;
  font: string;
  primaryColor: string;
  accentColor: string;
  transition: TransitionKind;
}

export const STYLES: Style[] = [
  { name: "Noir", font: "Inter", primaryColor: "#0b0b0c", accentColor: "#f5f5f5", transition: "fade" },
  { name: "Clean", font: "Montserrat", primaryColor: "#f5f5f5", accentColor: "#111111", transition: "cut" },
  { name: "Editorial", font: "Playfair Display", primaryColor: "#17130f", accentColor: "#e8dcc4", transition: "fade" },
  { name: "Festival", font: "Anton", primaryColor: "#4b23d6", accentColor: "#ffd23f", transition: "zoom" },
  { name: "Neon", font: "Bebas Neue", primaryColor: "#0a0a14", accentColor: "#39ff88", transition: "slide" },
  { name: "Poster", font: "Archivo Black", primaryColor: "#c9241c", accentColor: "#f4efe6", transition: "slide" },
  { name: "Soft", font: "DM Serif Display", primaryColor: "#1f3a34", accentColor: "#f2c6b4", transition: "fade" },
  { name: "Pop", font: "Poppins", primaryColor: "#e8306f", accentColor: "#ffffff", transition: "zoom" },
];

const loaded = new Set<string>();
/** Makes the downloadable fonts usable in the page, once. */
export function loadFonts() {
  for (const f of FONTS) {
    if (!f.url || loaded.has(f.name)) continue;
    loaded.add(f.name);
    void new FontFace(f.name, `url("${f.url}")`, { weight: "100 900" })
      .load()
      .then((face) => document.fonts.add(face))
      .catch(() => loaded.delete(f.name));
  }
}
