// Custom bottom bar: taller, with an accent pill behind the active icon. The
// pill springs (elastic) to the tab you pick, and the icon on it inverts.
import Feather from "@expo/vector-icons/Feather";
import type { Tabs } from "expo-router";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAccent } from "../accent";
import { useReducedMotion } from "../motion";
import { colors, fonts } from "../theme";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  index: "play-circle",
  quests: "flag",
  profile: "user",
};

const PILL_W = 64;
const PILL_H = 36;

export function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const A = useAccent();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(1)).current;

  const count = state.routes.length;
  const tabW = width / Math.max(count, 1);
  const target = state.index * tabW + (tabW - PILL_W) / 2;

  const placed = useRef(false);
  useEffect(() => {
    if (!width) return;
    // First layout, or reduced motion: place the pill without animating.
    if (!placed.current || reduced) {
      placed.current = true;
      x.setValue(target);
      return;
    }
    // Elastic move: spring with overshoot, plus a quick squash-and-stretch.
    Animated.parallel([
      Animated.spring(x, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 14 }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1.35, duration: 90, useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 16 }),
      ]),
    ]).start();
  }, [target, width, reduced, x, stretch]);

  return (
    <View
      accessibilityRole="tablist"
      style={{ backgroundColor: colors.bg, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) + 6 }}
    >
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: "row" }}>
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: PILL_W,
              height: PILL_H,
              borderRadius: PILL_H / 2,
              backgroundColor: A.accent,
              transform: [{ translateX: x }, { scaleX: stretch }],
            }}
          />
        )}
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const { options } = descriptors[route.key];
          const label = typeof options.title === "string" ? options.title : route.name;
          const onPress = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={{ flex: 1, alignItems: "center", minHeight: 56 }}
            >
              <View style={{ height: PILL_H, justifyContent: "center" }}>
                <Feather name={ICONS[route.name] ?? "circle"} size={22} color={focused ? A.onAccent : "#8A8A93"} />
              </View>
              <Text
                style={{
                  marginTop: 6,
                  fontFamily: focused ? fonts.bodyBold : fonts.bodyMedium,
                  fontSize: 12,
                  color: focused ? colors.text : "#8A8A93",
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
