// Quest details: what to do, line by line, what happens after, then Film.
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { questSteps, t } from "../i18n";
import { colors, ticketColors, type } from "../theme";
import type { Quest } from "../types";
import { questIcon } from "./Ticket";
import { Badge, Button, H, P, Sheet, STEP_ICON } from "./ui";

export function QuestSheet({ quest, onClose, onFilm }: { quest: Quest | null; onClose: () => void; onFilm: () => void }) {
  return (
    <Sheet visible={!!quest} onClose={onClose}>
      {quest && <Body quest={quest} onFilm={onFilm} />}
    </Sheet>
  );
}

function Body({ quest, onFilm }: { quest: Quest; onFilm: () => void }) {
  const c = ticketColors(quest.brand?.primaryColor);
  const steps = questSteps(quest);
  return (
    <>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <Badge name={questIcon(quest)} color={colors.accent} fg={colors.onAccent} size={52} />
        <View style={{ flex: 1 }}>
          <H level="title">{quest.title}</H>
          <Text style={[type.caption, { color: colors.muted }]}>{t.quests.duration}</Text>
        </View>
      </View>

      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 20 }}>
        <View style={s.block}>
          <Text style={s.blockTitle}>{t.quests.whatToDo}</Text>
          {steps.length > 0 ? (
            steps.map((st) => (
              <View key={st.kind} style={s.step}>
                <Badge name={STEP_ICON[st.kind]} color={st.kind === "avoid" ? colors.raised : colors.accent} fg={st.kind === "avoid" ? colors.text : colors.onAccent} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.caption, { color: colors.muted }]}>{st.label}</Text>
                  <Text style={[type.bodyStrong, { color: colors.text }]}>{st.text}</Text>
                </View>
              </View>
            ))
          ) : (
            <P>{quest.description}</P>
          )}
        </View>

        <View>
          <Text style={s.blockTitle}>{t.quests.next}</Text>
          <View style={s.flow}>
            {t.quests.flow.map((label, i) => (
              <View key={label} style={s.flowItem}>
                <View style={s.flowNum}>
                  <Text style={[type.label, { color: colors.text }]}>{i + 1}</Text>
                </View>
                <Text style={[type.caption, { color: colors.text }]}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <Button label={t.quests.film} icon="video" onPress={onFilm} />
    </>
  );
}

const s = StyleSheet.create({
  block: { backgroundColor: colors.raised, borderRadius: 20, padding: 16, gap: 14 },
  blockTitle: { ...type.label, color: colors.muted, marginBottom: 2 },
  step: { flexDirection: "row", gap: 12, alignItems: "center" },
  flow: { flexDirection: "row", gap: 8, marginTop: 10 },
  flowItem: { flex: 1, alignItems: "center", gap: 6 },
  flowNum: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.raised, alignItems: "center", justifyContent: "center" },
});
