import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";
import type { Quest } from "../types";
import { Poster } from "./Poster";
import { Body, Button, Popup } from "./ui";

/** Quest details popup: what to show, say and do, then Join. */
export function QuestDetails({ quest, onClose, onJoin }: { quest: Quest | null; onClose: () => void; onJoin: () => void }) {
  const rows: [string, string | null | undefined, string][] = quest
    ? [
        ["Show", quest.visible, colors.blue],
        ["Say", quest.said && `"${quest.said}"`, colors.orange],
        ["Vibe", quest.vibe, colors.amber],
        ["Avoid", quest.avoid, colors.red],
      ]
    : [];
  const filled = rows.filter(([, v]) => !!v);
  return (
    <Popup visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <Poster seed={quest.campaignId ?? quest.id} title={quest.title} kicker="30 seconds" height={170} titleSize={34} />
          <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 10 }}>
            {filled.length === 0 && !!quest.description && <Body muted>{quest.description}</Body>}
            {filled.map(([label, value, color]) => (
              <View key={label} style={s.row}>
                <View style={[s.tag, { backgroundColor: color }]}>
                  <Text style={[s.label, { color: color === colors.blue ? colors.text : "#000" }]}>{label}</Text>
                </View>
                <Body style={s.value}>{value}</Body>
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
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: colors.bg, borderRadius: 18, padding: 12 },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, minWidth: 58, alignItems: "center" },
  label: { fontFamily: fonts.bodyBold, fontSize: 13 },
  value: { flex: 1, fontSize: 17, lineHeight: 23, fontFamily: fonts.bodyMedium },
});
