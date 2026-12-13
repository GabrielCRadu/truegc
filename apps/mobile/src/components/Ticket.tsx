// A quest as a festival ticket: a black stub with the clip length, a
// perforation, then the title and the prompt.
import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Availability } from "../availability";
import { questPrompt, t } from "../i18n";
import { RIBBON_INK } from "../shades";
import { colors, RADIUS, SHADOW, ticketColors, type } from "../theme";
import type { Quest } from "../types";
import { isOver, TimeLine } from "./Availability";
import type { IconName } from "./ui";

export function questIcon(q: Pick<Quest, "said" | "visible">): IconName {
  if (q.said?.trim()) return "mic";
  return "video";
}

const STUB = 88;
const NOTCH = 24;

type Props = { quest: Quest; done: boolean; ribbon: string; a: Availability | null; now: number; onPress: () => void };

export function Ticket({ quest, done, ribbon, a, now, onPress }: Props) {
  const c = ticketColors(quest.brand?.primaryColor);
  const left = a && a.spots !== null ? Math.max(0, a.spots - a.taken) : null;
  return (
    <View style={[s.lift, isOver(a, now) && { opacity: 0.55 }]}>
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${quest.title}. ${questPrompt(quest)}${left === null ? "" : ` ${t.quests.places(left)}.`}${done ? ` ${t.quests.done}.` : ""}`}
      accessibilityHint={t.quests.open}
      style={({ pressed }) => [s.ticket, { backgroundColor: c.bg }, pressed && { backgroundColor: colors.raised }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      {/* The ribbon carries what differs between quests: places left, else its kind. */}
      <View style={[s.stub, { backgroundColor: ribbon }]}>
        {done ? (
          <Feather name="check" size={32} color={RIBBON_INK} />
        ) : left === null ? (
          <Feather name={questIcon(quest)} size={32} color={RIBBON_INK} />
        ) : (
          <Text style={s.big}>{left}</Text>
        )}
        {(done || left !== null) && <Text style={s.unit}>{done ? t.quests.done : t.quests.placesShort(left!)}</Text>}
      </View>
      {/* Perforation: notches and dots between stub and ticket. */}
      <View style={s.tear}>
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={s.dot} />
        ))}
      </View>
      <View style={[s.notch, { top: -NOTCH / 2 }]} />
      <View style={[s.notch, { bottom: -NOTCH / 2 }]} />

      <View style={s.main}>
        <Text style={[type.headline, { color: c.fg }]} numberOfLines={2}>
          {quest.title}
        </Text>
        <Text style={s.line} numberOfLines={3}>
          {questPrompt(quest)}
        </Text>
        {a && (
          <View style={s.facts}>
            <TimeLine a={a} now={now} />
          </View>
        )}
      </View>
    </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  ticket: { flexDirection: "row", borderRadius: RADIUS.block, overflow: "hidden", minHeight: 128 },
  // The shadow sits on a wrapper: the ticket itself clips its notches.
  lift: { borderRadius: RADIUS.block, boxShadow: SHADOW },
  stub: { width: STUB, alignItems: "center", justifyContent: "center" },
  big: { ...type.hero, color: RIBBON_INK },
  unit: { ...type.caption, color: RIBBON_INK, textAlign: "center" },
  tear: { position: "absolute", left: STUB - 2, top: 16, bottom: 16, justifyContent: "space-between" },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.surface },
  notch: { position: "absolute", left: STUB - NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: colors.bg },
  main: { flex: 1, padding: 16, gap: 8, justifyContent: "center" },
  line: { ...type.body, color: colors.muted },
  facts: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4, marginTop: 4 },
});
