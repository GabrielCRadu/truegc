import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";
import type { Quest } from "../types";
import { Body, Button, Popup, Title } from "./ui";

export const ROLE_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  hook: { bg: colors.blue, text: colors.text, label: "Hook" },
  content: { bg: colors.orange, text: "#000", label: "Content" },
  cta: { bg: colors.cream, text: "#000", label: "CTA" },
};

/** Quest details popup: what to show, say and do, then Join. */
export function QuestDetails({ quest, onClose, onJoin }: { quest: Quest | null; onClose: () => void; onJoin: () => void }) {
  const rows: [string, string | null | undefined][] = quest
    ? [
        ["Show", quest.visible],
        ["Say", quest.said],
        ["Vibe", quest.vibe],
        ["Avoid", quest.avoid],
      ]
    : [];
  return (
    <Popup visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <Title style={{ fontSize: 26 }}>{quest.title}</Title>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 14 }}>
            {!!quest.description && <Body muted>{quest.description}</Body>}
            {rows
              .filter(([, v]) => !!v)
              .map(([label, value]) => (
                <View key={label} style={s.row}>
                  <Text style={s.label}>{label}</Text>
                  <Body style={{ flex: 1 }}>{value}</Body>
                </View>
              ))}
          </ScrollView>
          <Button label="Join" onPress={onJoin} />
        </>
      )}
    </Popup>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  label: { width: 56, fontFamily: fonts.bodyBold, fontSize: 14, color: colors.amber, paddingTop: 2 },
});
