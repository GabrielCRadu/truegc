// Time left and places, shown on campaign cards, tickets and the quest sheet.
import Feather from "@expo/vector-icons/Feather";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { isClosed, isFull, timeLeft, timeShare, type Availability } from "../availability";
import { t } from "../i18n";
import { colors, type } from "../theme";

/** The clock, ticking only while the screen is in front. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const id = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(id);
    }, []),
  );
  return now;
}

/** A thin bar that grows or shrinks to its value. */
function Bar({ share }: { share: number }) {
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = withTiming(share, { duration: 600 });
  }, [share, width]);
  const style = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  return (
    <View style={s.track}>
      <Animated.View style={[s.fill, style]} />
    </View>
  );
}

export function TimeLine({ a, now, bar }: { a: Availability; now: number; bar?: boolean }) {
  const { kind, text } = timeLeft(a.closesAt, now);
  if (kind === "none") return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.line}>
        <Feather name="clock" size={14} color={colors.accent} />
        <Text style={[type.caption, s.text]}>{text}</Text>
      </View>
      {bar && kind !== "closed" && <Bar share={timeShare(a, now)} />}
    </View>
  );
}

export function PlacesLine({ a, bar }: { a: Availability; bar?: boolean }) {
  if (a.spots === null) return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.line}>
        <Feather name="users" size={14} color={colors.accent} />
        <Text style={[type.caption, s.text]}>{t.quests.places(Math.max(0, a.spots - a.taken))}</Text>
      </View>
      {bar && <Bar share={Math.min(1, a.taken / a.spots)} />}
    </View>
  );
}

export const isOver = (a: Availability | null, now: number) => !!a && (isClosed(a, now) || isFull(a));

const s = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { color: colors.accent },
  track: { height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: colors.raised },
  fill: { height: "100%", borderRadius: 2, backgroundColor: colors.accent },
});
