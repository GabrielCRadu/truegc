// Quest details: the one prompt saying what to film and where, then Film.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { questPrompt, t } from "../i18n";
import { colors, type } from "../theme";
import type { Quest } from "../types";
import { questIcon } from "./Ticket";
import { Badge, Button, H, Sheet } from "./ui";

export function QuestSheet({ quest, onClose, onFilm }: { quest: Quest | null; onClose: () => void; onFilm: () => void }) {
  return (
    <Sheet visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
            <Badge name={questIcon(quest)} color={colors.accent} fg={colors.onAccent} size={52} />
            <View style={{ flex: 1 }}>
              <H level="title">{quest.title}</H>
              <Text style={[type.caption, { color: colors.muted }]}>{t.quests.duration}</Text>
            </View>
          </View>
          <ScrollView style={{ flexGrow: 0 }}>
            <Text style={s.prompt}>{questPrompt(quest)}</Text>
          </ScrollView>
          <Button label={t.quests.film} icon="video" onPress={onFilm} />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  prompt: { ...type.title, fontSize: 22, lineHeight: 30, color: colors.text, backgroundColor: colors.raised, borderRadius: 20, padding: 18, overflow: "hidden" },
});
