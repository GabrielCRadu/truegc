// Bottom bar: a pink pill sits behind the active icon (icon turns black on it)
// and springs to the tab you pick.
import Feather from "@expo/vector-icons/Feather";
import type { Tabs } from "expo-router";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../motion";
import { colors, fonts } from "../theme";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  quests: "target",
  index: "play-circle",
  profile: "user",
};

const PILL_W = 64;
const PILL_H = 36;

export function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const placed = useRef(false);

  const tabW = width / Math.max(state.routes.length, 1);
  const target = state.index * tabW + (tabW - PILL_W) / 2;

  useEffect(() => {
    if (!width) return;
    // First layout, or reduced motion: place the pill without animating.
    if (!placed.current || reduced) {
      placed.current = true;
      x.setValue(target);
      return;
    }
    // Gentle spring with a small overshoot, plus a slight stretch while moving.
    Animated.parallel([
      Animated.spring(x, { toValue: target, useNativeDriver: true, speed: 16, bounciness: 5 }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1.1, duration: 80, useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 4 }),
      ]),
    ]).start();
  }, [target, width, reduced, x, stretch]);

  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: colors.surface,
        paddingTop: 12,
        paddingBottom: Math.max(insets.bottom, 12) + 6,
        // Soft upward shadow so the bar sits above the content.
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
        elevation: 12,
        zIndex: 1,
      }}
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
              backgroundColor: colors.accent,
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
                <Feather name={ICONS[route.name] ?? "circle"} size={22} color={focused ? colors.onAccent : colors.muted} />
              </View>
              <Text
                style={{
                  marginTop: 6,
                  fontFamily: focused ? fonts.bodyBold : fonts.bodyMedium,
                  fontSize: 12,
                  color: focused ? colors.text : colors.muted,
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
