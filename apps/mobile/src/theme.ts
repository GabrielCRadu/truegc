// "Stage pass": black stage, quests as coloured tickets, one hot pink for
// actions. Status colours always come with an icon and a word.
export const colors = {
  bg: "#000000",
  surface: "#141416",
  raised: "#1F1F23",
  text: "#FFFFFF",
  muted: "#A1A1AA", // 8.3:1 on black
  pink: "#FF3D8B",
  onPink: "#000000",
  checking: "#FFC24B",
  inFeed: "#3DDC84",
  rejected: "#FF5C5C",
};

export const fonts = {
  heading: "BricolageGrotesque_800ExtraBold",
  headingBold: "BricolageGrotesque_700Bold",
  body: "InstrumentSans_400Regular",
  bodyMedium: "InstrumentSans_500Medium",
  bodyBold: "InstrumentSans_600SemiBold",
};

export const type = {
  hero: { fontFamily: fonts.heading, fontSize: 48, lineHeight: 50, letterSpacing: -1.5 },
  display: { fontFamily: fonts.heading, fontSize: 36, lineHeight: 40, letterSpacing: -1 },
  title: { fontFamily: fonts.headingBold, fontSize: 24, lineHeight: 28, letterSpacing: -0.4 },
  headline: { fontFamily: fonts.headingBold, fontSize: 20, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 23 },
  label: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
} as const;

export const TOUCH = 48;
export const RADIUS = { button: 16, block: 20 };

/** Relative luminance (0..1) of a #rrggbb colour; null if not parseable. */
function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Ticket colour for a brand: its primary colour if it stands out on black, else pink. */
export function ticketColors(brandColor?: string | null): { bg: string; fg: string } {
  const L = brandColor ? luminance(brandColor) : null;
  if (L === null || L < 0.06) return { bg: colors.pink, fg: colors.onPink };
  return { bg: brandColor!, fg: L > 0.18 ? "#000000" : "#FFFFFF" };
}
