// Grey shapes where the cards will be, so nothing jumps when data arrives.
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, RADIUS } from "../theme";

export function CardSkeletons() {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <Animated.View style={[s.list, style]} accessibilityElementsHidden>
        {[0, 1, 2].map((i) => (
          <View key={i} style={s.card}>
            <View style={[s.bone, { width: "60%", height: 22 }]} />
            <View style={[s.bone, { width: "35%", height: 14 }]} />
            <View style={[s.bone, { width: "100%", height: 4 }]} />
          </View>
        ))}
      </Animated.View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, paddingTop: 28, gap: 16 },
  card: { gap: 12, padding: 18, borderRadius: RADIUS.block, backgroundColor: colors.surface },
  bone: { borderRadius: 8, backgroundColor: colors.raised },
});
