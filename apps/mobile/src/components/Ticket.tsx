// A quest as a festival ticket: stub with what kind of clip it is and its
// length, a tear line, then the title and what to do. Colour = the brand.
import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { questSteps, questSummary, t } from "../i18n";
import { colors, RADIUS, ticketColors, type } from "../theme";
import type { Quest } from "../types";
import type { IconName } from "./ui";

export function questIcon(q: Pick<Quest, "said" | "visible">): IconName {
  if (q.said?.trim()) return "mic";
  if (q.visible?.trim()) return "eye";
  return "video";
}

const STUB = 76;
const NOTCH = 22;

export function Ticket({ quest, onPress }: { quest: Quest; onPress: () => void }) {
  const c = ticketColors(quest.brand?.primaryColor);
  const steps = questSteps(quest);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${quest.title}. ${t.quests.duration}. ${questSummary(quest)}`}
      accessibilityHint={t.quests.open}
      style={({ pressed }) => [s.ticket, { backgroundColor: c.bg }, pressed && { backgroundColor: colors.raised }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={s.stub}>
        <Feather name={questIcon(quest)} size={26} color={c.fg} />
        <Text style={[s.secs, { color: c.fg }]}>{t.quests.seconds}</Text>
      </View>

      <View style={s.tear}>
        {Array.from({ length: 9 }).map((_, i) => (
          <View key={i} style={[s.dash, { backgroundColor: c.fg }]} />
        ))}
      </View>
      <View style={[s.notch, { top: -NOTCH / 2 }]} />
      <View style={[s.notch, { bottom: -NOTCH / 2 }]} />

      <View style={s.main}>
        <Text style={[type.headline, { color: c.fg }]} numberOfLines={2}>
          {quest.title}
        </Text>
        {steps.length > 0 ? (
          steps.slice(0, 2).map((st) => (
            <Text key={st.kind} style={[s.line, { color: c.fg }]} numberOfLines={1}>
              <Text style={s.lineLabel}>{st.label}{st.kind === "vibe" ? ":" : ""} </Text>
              {st.text}
            </Text>
          ))
        ) : (
          <Text style={[s.line, { color: c.fg }]} numberOfLines={2}>
            {quest.description}
          </Text>
        )}
      </View>
      <Feather name="chevron-right" size={22} color={c.fg} style={{ alignSelf: "center", marginRight: 12 }} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  ticket: { flexDirection: "row", borderRadius: RADIUS.block, overflow: "hidden", minHeight: 112 },
  stub: { width: STUB, alignItems: "center", justifyContent: "center", gap: 6 },
  secs: { ...type.label, fontSize: 14 },
  tear: { width: 2, paddingVertical: 14, justifyContent: "space-between", opacity: 0.35 },
  dash: { width: 2, height: 5, borderRadius: 1 },
  notch: { position: "absolute", left: STUB + 1 - NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: colors.bg },
  main: { flex: 1, paddingVertical: 16, paddingLeft: 16, paddingRight: 8, gap: 6, justifyContent: "center" },
  line: { ...type.body, fontSize: 15, lineHeight: 20, opacity: 0.85 },
  lineLabel: { fontFamily: "InstrumentSans_600SemiBold", opacity: 1 },
});
