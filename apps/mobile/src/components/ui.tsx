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
import { colors, fonts, type } from "../theme";
import { useReducedMotion } from "../motion";
import { t } from "../i18n";

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.title, style]}>{children}</Text>;
}

export function Body({ children, style, muted }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean }) {
  return <Text style={[s.body, muted && { color: colors.muted }, style]}>{children}</Text>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: "main" | "dark";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, kind = "main", disabled, style }: ButtonProps) {
  const main = kind === "main";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: main ? colors.text : colors.card, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={[s.btnText, { color: main ? "#000" : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, color = colors.card, textColor = colors.text }: { label: string; color?: string; textColor?: string }) {
  return (
    <View style={[s.chip, { backgroundColor: color }]}>
      <Text style={[s.chipText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

/** Bottom popup used for Quest details, Uploading and Rejected. */
export function Popup({ visible, onClose, children }: { visible: boolean; onClose?: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduced ? "none" : "slide"} onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t.common.close} />
      <View style={s.sheet}>{children}</View>
    </Modal>
  );
}

export function Loading() {
  return (
    <View style={s.center}>
      <ActivityIndicator color={colors.text} />
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={[s.center, { gap: 16, padding: 24 }]}>
      <Body muted style={{ textAlign: "center" }}>{message}</Body>
      <Button label={t.common.retry} onPress={onRetry} />
    </View>
  );
}

const s = StyleSheet.create({
  title: { ...type.title, color: colors.text },
  body: { ...type.body, color: colors.text },
  btn: { height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  btnText: { ...type.label, fontSize: 16 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, alignSelf: "flex-start" },
  chipText: { ...type.caption },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
    gap: 16,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
});
