import { ScrollView, StyleSheet, Text } from "react-native";
import { describeQuest, t } from "../i18n";
import { colors, type } from "../theme";
import type { Quest } from "../types";
import { Body, Button, Popup, Title } from "./ui";

/** Quest details popup: title, length, the quest's description, then Join. */
export function QuestDetails({ quest, onClose, onJoin }: { quest: Quest | null; onClose: () => void; onJoin: () => void }) {
  return (
    <Popup visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <Title>{quest.title}</Title>
          <Text style={s.meta}>{t.quests.duration}</Text>
          {!!describeQuest(quest) && (
            <ScrollView style={{ maxHeight: 320 }}>
              <Body style={{ fontSize: 18, lineHeight: 26 }}>{describeQuest(quest)}</Body>
            </ScrollView>
          )}
          <Button label={t.common.join} onPress={onJoin} />
        </>
      )}
    </Popup>
  );
}

const s = StyleSheet.create({
  meta: { ...type.caption, color: colors.muted, marginTop: -8 },
});
