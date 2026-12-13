// Quest details: the one prompt saying what to film and where, then Film.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { filmBlock, type Availability } from "../availability";
import { questPrompt, t } from "../i18n";
import { colors, type } from "../theme";
import type { Quest } from "../types";
import { PlacesLine, TimeLine } from "./Availability";
import { questIcon } from "./Ticket";
import { Badge, Button, H, Sheet } from "./ui";

type Props = { quest: Quest | null; a: Availability | null; now: number; sent: boolean; onClose: () => void; onFilm: () => void };

export function QuestSheet({ quest, a, now, sent, onClose, onFilm }: Props) {
  const block = filmBlock(a, now, sent);
  // With limited places, sending the clip is what signs a person up.
  const signsUp = !block && a?.spots != null;
  const label = block === "closed" ? t.quests.closed : block === "full" ? t.quests.full : block === "sent" ? t.quests.alreadySent : signsUp ? t.quests.joinFilm : t.quests.film;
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
          {signsUp && <Text style={[type.caption, { color: colors.muted }]}>{t.quests.placeOnSend}</Text>}
          <Button label={label} icon={block ? "lock" : signsUp ? "user-plus" : "video"} onPress={onFilm} disabled={!!block} />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  prompt: { ...type.body, color: colors.text },
});
