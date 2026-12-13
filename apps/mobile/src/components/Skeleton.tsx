// Grey shapes where the cards will be, so nothing jumps when data arrives.
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View, type DimensionValue } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, RADIUS } from "../theme";

/** The shared slow pulse around any set of grey shapes. */
function Shapes({ children }: { children: ReactNode }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <Animated.View style={[s.list, style]} accessibilityElementsHidden>
        {children}
      </Animated.View>
    </SafeAreaView>
  );
}

const Bone = ({ w, h, r = 8 }: { w: DimensionValue; h: number; r?: number }) => <View style={[s.bone, { width: w, height: h, borderRadius: r }]} />;

export function CardSkeletons() {
  return (
    <Shapes>
      {[0, 1, 2].map((i) => (
        <View key={i} style={s.card}>
          <Bone w="60%" h={24} />
          <Bone w="36%" h={16} />
          <Bone w="100%" h={4} />
        </View>
      ))}
    </Shapes>
  );
}

/** A vertical video and its title. */
export function FeedSkeleton() {
  return (
    <Shapes>
      <Bone w="100%" h={480} r={RADIUS.block} />
      <Bone w="52%" h={24} />
      <Bone w="32%" h={16} />
    </Shapes>
  );
}

/** Name, the numbers block and a few clips. */
export function ProfileSkeleton() {
  return (
    <Shapes>
      <View style={s.row}>
        <Bone w={56} h={56} r={28} />
        <Bone w="48%" h={24} />
      </View>
      <Bone w="100%" h={96} r={RADIUS.block} />
      {[0, 1, 2].map((i) => (
        <Bone key={i} w="100%" h={72} r={RADIUS.block} />
      ))}
    </Shapes>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, paddingTop: 28, gap: 16 },
  card: { gap: 12, padding: 16, borderRadius: RADIUS.block, backgroundColor: colors.surface },
  // Slightly darker than the page, so bare shapes show on it too.
  bone: { backgroundColor: "#E2E2E6" },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
});
