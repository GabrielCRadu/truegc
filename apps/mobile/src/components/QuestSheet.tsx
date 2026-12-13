// Quest details: the one prompt saying what to film and where, then Film.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { isBlocked, isClosed, type Availability } from "../availability";
import { questPrompt, t } from "../i18n";
import { colors, type } from "../theme";
import type { Quest } from "../types";
import { PlacesLine, TimeLine } from "./Availability";
import { questIcon } from "./Ticket";
import { Badge, Button, H, Sheet } from "./ui";

type Props = { quest: Quest | null; a: Availability | null; now: number; joined: boolean; onClose: () => void; onFilm: () => void };

export function QuestSheet({ quest, a, now, joined, onClose, onFilm }: Props) {
  // Someone who already holds a place can film even when the quest is full.
  const blocked = joined ? !!a && !a.mock && isClosed(a, now) : isBlocked(a, now);
  return (
    <Sheet visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
            <Badge name={questIcon(quest)} color={colors.accent} fg={colors.onAccent} size={52} />
            <View style={{ flex: 1 }}>
              <H level="title">{quest.title}</H>
              <Text style={[type.caption, { color: colors.muted }]}>{t.quests.duration}</Text>
            </View>
          </View>
          <ScrollView style={{ flexGrow: 0 }}>
            <Text style={s.prompt}>{questPrompt(quest)}</Text>
          </ScrollView>
          {a && (
            <View style={{ gap: 16 }}>
              <TimeLine a={a} now={now} bar />
              <PlacesLine a={a} bar />
            </View>
          )}
          {!joined && !blocked && a?.spots != null && (
            <Text style={[type.caption, { color: colors.muted }]}>{t.quests.joinPlace}</Text>
          )}
          <Button
            label={blocked ? (a && isClosed(a, now) ? t.quests.closed : t.quests.full) : joined ? t.quests.film : t.quests.joinFilm}
            icon={blocked ? "lock" : joined ? "video" : "user-plus"}
            onPress={onFilm}
            disabled={blocked}
          />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  prompt: { ...type.body, color: colors.text },
});
