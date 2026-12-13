// The title of a campaign: tap to unfold its quests.
import Feather from "@expo/vector-icons/Feather";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { t } from "../i18n";
import { TIMING } from "../motion";
import { colors, RADIUS, SHADOW, type } from "../theme";
import { H } from "./ui";

type Props = {
  title: string;
  count: number;
  sent: number;
  open: boolean;
  over: boolean;
  onPress: () => void;
};

export function CampaignCard({ title, count, sent, open, over, onPress }: Props) {
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.value = withTiming(open ? 1 : 0, { duration: TIMING.enter });
  }, [open, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
  const sub = `${t.quests.count(count)}${sent > 0 ? ` · ${t.quests.progress(sent, count)}` : ""}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [s.card, over && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={s.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <H level="title">{title}</H>
          <Text style={[type.caption, { color: colors.muted }]}>{sub}</Text>
        </View>
        <View style={s.chevron}>
          <Animated.View style={chevron}>
            <Feather name="chevron-down" size={24} color={colors.onAccent} />
          </Animated.View>
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, borderRadius: RADIUS.block, backgroundColor: colors.surface, boxShadow: SHADOW },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  chevron: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
});
