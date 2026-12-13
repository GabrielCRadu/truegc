// Light: near-white background, white elements, black text. The brand navy (the
// logo's blue) marks actions and blocks. States are told by icon and word.
export const colors = {
  bg: "#EDEDEF", // near-white app background
  surface: "#FFFFFF", // white elements: tickets, rows, sheets, tab bar
  raised: "#F1F1F3", // blocks inside white elements, icon circles
  border: "#D4D4D8",
  text: "#0A0A0A",
  muted: "#5F5F66", // 6.2:1 on white
  accent: "#1B264F", // brand navy, 14:1 with white text
  onAccent: "#FFFFFF",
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
export const RADIUS = { small: 14, block: 20, pill: 28 };
/** Lifts white elements off the near-white background. */
export const SHADOW = "0px 4px 14px rgba(10,10,10,0.09)";

/** Ticket colours: monochrome, white ticket with black text. */
export function ticketColors(_brandColor?: string | null): { bg: string; fg: string } {
  return { bg: colors.surface, fg: colors.text };
}
