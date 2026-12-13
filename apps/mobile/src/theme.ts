// Light: near-white background, white elements, black text. Actions are black;
// quest ribbons get the pastels of shades.ts.

export const colors = {
  bg: "#EDEDEF", // near-white app background
  surface: "#FFFFFF", // white elements: tickets, rows, sheets, tab bar
  raised: "#F1F1F3", // blocks inside white elements, icon circles
  border: "#D4D4D8",
  text: "#0A0A0A",
  muted: "#5F5F66", // 6.2:1 on white
  accent: "#0A0A0A", // primary actions are black
  onAccent: "#FFFFFF",
  brand: "#0A0A0A", // black blocks: poster, numbers
  onBrand: "#FFFFFF",
};

export const fonts = {
  heading: "BricolageGrotesque_700Bold",
  body: "InstrumentSans_400Regular",
  bodyBold: "InstrumentSans_700Bold",
};

// Four sizes (32, 22, 16, 13) and two weights. Add no others.
const big = { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, letterSpacing: -1 };
const heading = { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 };

export const type = {
  hero: big,
  display: big,
  title: heading,
  headline: heading,
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 23 },
  label: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 22 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
} as const;

export const TOUCH = 48;
export const RADIUS = { small: 14, block: 20, pill: 28 };
/** Lifts white elements off the near-white background. */
/** Lifts white elements off the near-white background. */
export const SHADOW = "0px 4px 14px rgba(10,10,10,0.09)";

/** Ticket colours: monochrome, white ticket with black text. */
export function ticketColors(_brandColor?: string | null): { bg: string; fg: string } {
  return { bg: colors.surface, fg: colors.text };
}
