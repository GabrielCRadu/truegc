// A slightly crooked sticker, like the ones slapped on festival gear.
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme";

export function Sticker({ label, bg, fg, tilt = -4 }: { label: string; bg: string; fg: string; tilt?: number }) {
  return (
    <View style={[s.sticker, { backgroundColor: bg, transform: [{ rotate: `${tilt}deg` }] }]}>
      <Text style={[s.text, { color: fg }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  sticker: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, alignSelf: "flex-start" },
  text: { fontFamily: fonts.bodyBold, fontSize: 14 },
});
