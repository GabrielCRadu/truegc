// An icon in a soft accent circle. Used where the icon carries meaning: what a
// quest asks for, a step of the flow, a clip's state, an empty screen.
import Feather from "@expo/vector-icons/Feather";
import { View } from "react-native";
import { tint, useAccent } from "../accent";

type Props = { name: keyof typeof Feather.glyphMap; size?: number; solid?: boolean };

export function IconBadge({ name, size = 40, solid }: Props) {
  const A = useAccent();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: solid ? A.accent : tint(A.accent),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Feather name={name} size={Math.round(size * 0.48)} color={solid ? A.onAccent : A.accent} />
    </View>
  );
}

/** Which icon says what a quest asks for. */
export function questIcon(q: { said?: string | null; visible?: string | null }): keyof typeof Feather.glyphMap {
  if (q.said?.trim()) return "mic";
  if (q.visible?.trim()) return "eye";
  return "video";
}
