// Design version C, monochrome: near-black app, greys and white only.
export const colors = {
  bg: "#09090B",
  card: "#101013",
  line: "#1C1C21",
  text: "#FAFAFA",
  muted: "#A3A3A8",
  graphite: "#303034", // poster colours
  grey: "#A3A3A8",
  paper: "#F2F2F2",
};

export const fonts = {
  heading: "BricolageGrotesque_700Bold",
  headingMedium: "BricolageGrotesque_600SemiBold",
  body: "InstrumentSans_400Regular",
  bodyMedium: "InstrumentSans_500Medium",
  bodyBold: "InstrumentSans_600SemiBold",
};

// Type scale (1.25 steps). Screens use these roles instead of picking sizes.
// Poster headlines are the one exception: they size to their poster.
export const type = {
  display: { fontFamily: fonts.heading, fontSize: 40, lineHeight: 44, letterSpacing: -0.8 },
  title: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, letterSpacing: -0.4 },
  headline: { fontFamily: fonts.headingMedium, fontSize: 20, lineHeight: 26 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.bodyMedium, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
} as const;

/** Minimum touch target (Android 48dp; also clears iOS 44pt). */
export const TOUCH = 48;
