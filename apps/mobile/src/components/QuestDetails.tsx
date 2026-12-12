// Quest details as a festival ticket: the quest on the main part, a torn
// perforation, then the stub with what to do and Join.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAccent } from "../accent";
import { describeQuest, t } from "../i18n";
import { colors, fonts } from "../theme";
import type { Quest } from "../types";
import { Body, Button, Popup } from "./ui";

export function QuestDetails({ quest, onClose, onJoin }: { quest: Quest | null; onClose: () => void; onJoin: () => void }) {
  const A = useAccent();
  return (
    <Popup visible={!!quest} onClose={onClose}>
      {quest && (
        <View style={[s.ticket, { backgroundColor: A.accent }]}>
          <View style={s.main}>
            <Text style={[s.time, { color: A.onAccent }]}>{t.quests.duration}</Text>
            <Text style={[s.title, { color: A.onAccent }]}>{quest.title}</Text>
          </View>

          <View style={s.perf}>
            <View style={[s.notch, s.notchLeft]} />
            <View style={[s.dash, { borderColor: A.onAccent }]} />
            <View style={[s.notch, s.notchRight]} />
          </View>

          <View style={s.stub}>
            <ScrollView style={{ maxHeight: 260 }}>
              <Body style={[s.desc, { color: A.onAccent }]}>{describeQuest(quest)}</Body>
            </ScrollView>
            <Button label={t.common.join} kind="dark" onPress={onJoin} />
          </View>
        </View>
      )}
    </Popup>
  );
}

const NOTCH = 26;

const s = StyleSheet.create({
  ticket: { borderRadius: 22, overflow: "hidden" },
  main: { padding: 22, paddingBottom: 18, gap: 4 },
  time: { fontFamily: fonts.bodyBold, fontSize: 15, opacity: 0.75 },
  title: { fontFamily: fonts.display, fontSize: 46, lineHeight: 52, textTransform: "uppercase" },
  perf: { height: NOTCH, justifyContent: "center" },
  // Punched holes take the popup's colour so the ticket looks torn there.
  notch: { position: "absolute", width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: colors.card },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  dash: { marginHorizontal: NOTCH * 0.75, borderTopWidth: 2, borderStyle: "dashed", opacity: 0.45 },
  stub: { padding: 22, paddingTop: 14, gap: 18 },
  desc: { fontFamily: fonts.bodyMedium, fontSize: 18, lineHeight: 26 },
});
