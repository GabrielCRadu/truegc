import Feather from "@expo/vector-icons/Feather";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, type StepKind } from "../i18n";
import { useReducedMotion } from "../motion";
import { colors, RADIUS, TOUCH, type } from "../theme";

export type IconName = keyof typeof Feather.glyphMap;

export function H({ children, style, level = "title" }: { children: ReactNode; style?: StyleProp<TextStyle>; level?: "hero" | "display" | "title" | "headline" }) {
  return (
    <Text accessibilityRole="header" style={[type[level], { color: colors.text }, style]}>
      {children}
    </Text>
  );
}

export function P({ children, style, muted }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean }) {
  return <Text style={[type.body, { color: muted ? colors.muted : colors.text }, style]}>{children}</Text>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary";
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, kind = "primary", icon, disabled, style }: ButtonProps) {
  const primary = kind === "primary";
  const fg = primary ? colors.onAccent : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        s.btn,
        primary ? { backgroundColor: colors.accent } : { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
        { opacity: disabled ? 0.4 : 1 },
        pressed && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {icon && <Feather name={icon} size={20} color={fg} />}
      <Text style={[type.label, { fontSize: 16, color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Icon in a filled circle. Decorative: the text next to it carries the meaning. */
export function Badge({ name, color, fg = colors.text, size = 40 }: { name: IconName; color: string; fg?: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: "center", justifyContent: "center" }}
    >
      <Feather name={name} size={Math.round(size * 0.5)} color={fg} />
    </View>
  );
}

export const STEP_ICON: Record<StepKind, IconName> = { show: "eye", say: "mic", vibe: "zap", avoid: "slash" };

/** Bottom sheet for quest details, uploading and rejected clips. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose?: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType={reduced ? "fade" : "slide"} onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessible={!!onClose} accessibilityRole="button" accessibilityLabel={t.common.close} />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
        <View style={s.grabber} />
        {children}
      </View>
    </Modal>
  );
}

export function Loading() {
  return (
    <View style={s.center}>
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={[s.center, { gap: 20, padding: 24 }]}>
      <Badge name="wifi-off" color={colors.raised} fg={colors.text} size={64} />
      <P muted style={{ textAlign: "center" }}>{message}</P>
      <Button label={t.common.retry} icon="refresh-cw" onPress={onRetry} />
    </View>
  );
}

const s = StyleSheet.create({
  btn: {
    minHeight: 56,
    borderRadius: RADIUS.button,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 20,
    maxHeight: "88%",
  },
  grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, minHeight: TOUCH },
});
