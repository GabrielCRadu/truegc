// Flat, print-like poster: a colour block with simple geometric shapes and a
// big heading. The seed picks colour + composition so each campaign keeps its
// own poster. Plain Views only (no svg dependency).
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fonts, type } from "../theme";
import { useAccent } from "../accent";

export function posterPalettes(accent: string, onAccent: string) {
  return [
    { bg: colors.graphite, ink: colors.paper, a: accent, b: colors.paper },
    { bg: accent, ink: onAccent, a: colors.paper, b: colors.graphite },
    { bg: colors.paper, ink: "#09090B", a: accent, b: colors.graphite },
    { bg: colors.graphite, ink: colors.paper, a: colors.paper, b: accent },
  ];
}

export function seedOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function usePalette(seed: string) {
  const { accent, onAccent } = useAccent();
  const list = posterPalettes(accent, onAccent);
  return list[seedOf(seed) % list.length]!;
}

type Props = {
  seed: string;
  title: string;
  /** Supporting line under the title (no eyebrow labels above titles). */
  kicker?: string;
  height?: number;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  titleSize?: number;
};

export function Poster({ seed, title, kicker, height = 220, children, style, titleSize = 40 }: Props) {
  const p = usePalette(seed);
  const n = seedOf(seed) % 4;
  return (
    <View style={[s.poster, { backgroundColor: p.bg, height }, style]}>
      <Shapes n={n} a={p.a} b={p.b} ink={p.ink} h={height} />
      <View style={s.text}>
        <Text
          style={[s.title, { color: p.ink, fontSize: titleSize, lineHeight: Math.round(titleSize * 1.02) }]}
          numberOfLines={3}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {!!kicker && <Text style={[s.kicker, { color: p.ink }]}>{kicker}</Text>}
        {children}
      </View>
    </View>
  );
}

function Shapes({ n, a, b, ink, h }: { n: number; a: string; b: string; ink: string; h: number }) {
  const big = h * 0.9;
  switch (n) {
    case 0: // sun + bar
      return (
        <>
          <View style={[s.abs, { right: -big * 0.25, top: -big * 0.2, width: big, height: big, borderRadius: big / 2, backgroundColor: a }]} />
          <View style={[s.abs, { right: 24, bottom: 24, width: 64, height: 14, backgroundColor: ink }]} />
        </>
      );
    case 1: // half circle + square
      return (
        <>
          <View style={[s.abs, { right: -10, bottom: -big / 2, width: big, height: big, borderRadius: big / 2, backgroundColor: a }]} />
          <View style={[s.abs, { right: big * 0.55, top: 22, width: 44, height: 44, backgroundColor: b, transform: [{ rotate: "12deg" }] }]} />
        </>
      );
    case 2: // stacked stripes + dot
      return (
        <>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[s.abs, { right: -20, top: 24 + i * 34, width: h * 0.75, height: 20, backgroundColor: i === 1 ? b : a }]} />
          ))}
          <View style={[s.abs, { right: 28, bottom: 26, width: 36, height: 36, borderRadius: 18, backgroundColor: ink }]} />
        </>
      );
    default: // quarter circle + triangle
      return (
        <>
          <View style={[s.abs, { right: 0, top: 0, width: big * 0.8, height: big * 0.8, borderBottomLeftRadius: big * 0.8, backgroundColor: a }]} />
          <View
            style={[
              s.abs,
              {
                right: 30,
                bottom: 22,
                width: 0,
                height: 0,
                borderLeftWidth: 26,
                borderRightWidth: 26,
                borderBottomWidth: 44,
                borderLeftColor: "transparent",
                borderRightColor: "transparent",
                borderBottomColor: b,
              },
            ]}
          />
        </>
      );
  }
}

/** Small geometric mark used next to list rows. */
export function Mark({ seed, size = 40 }: { seed: string; size?: number }) {
  const p = usePalette(seed);
  const n = seedOf(seed) % 3;
  const radius = n === 0 ? size / 2 : n === 1 ? 6 : 0;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: p.bg, overflow: "hidden" }}>
      <View
        style={{
          position: "absolute",
          width: size * 0.6,
          height: size * 0.6,
          borderRadius: n === 1 ? size : 0,
          right: -size * 0.1,
          bottom: -size * 0.1,
          backgroundColor: p.a,
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  poster: { borderRadius: 28, overflow: "hidden", justifyContent: "flex-end" },
  abs: { position: "absolute" },
  text: { padding: 22, gap: 6 },
  kicker: { ...type.label, opacity: 0.85 },
  title: { fontFamily: fonts.heading, letterSpacing: -1 },
});
