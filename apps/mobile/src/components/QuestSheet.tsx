// Quest details: the one prompt saying what to film and where, then Film.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { isBlocked, isClosed, type Availability } from "../availability";
import { questPrompt, t } from "../i18n";
import { colors, type } from "../theme";
import type { Quest } from "../types";
import { PlacesLine, TimeLine } from "./Availability";
import { questIcon } from "./Ticket";
import { Badge, Button, H, Sheet } from "./ui";

type Props = { quest: Quest | null; a: Availability | null; now: number; onClose: () => void; onFilm: () => void };

export function QuestSheet({ quest, a, now, onClose, onFilm }: Props) {
  const blocked = isBlocked(a, now);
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
          {a && (
            <View style={{ gap: 14 }}>
              <TimeLine a={a} now={now} bar />
              <PlacesLine a={a} bar />
            </View>
          )}
          <Button
            label={blocked ? (a && isClosed(a, now) ? t.quests.closed : t.quests.full) : t.quests.film}
            icon={blocked ? "lock" : "video"}
            onPress={onFilm}
            disabled={blocked}
          />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  prompt: { ...type.body, fontFamily: "InstrumentSans_500Medium", fontSize: 19, lineHeight: 28, color: colors.text },
});
