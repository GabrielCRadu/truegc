// Entry screen. Real sign-in / sign-up goes here later; it must keep the
// terms step (no account without agreeing to the image-use terms).
// Demo: the button signs in as the current demo person, or the first attendee.
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Badge, Button, H, type IconName } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { TERMS_POINTS, TERMS_TITLE } from "../terms";
import { colors, TOUCH, type } from "../theme";

const STEP_ICONS: IconName[] = ["target", "video", "film"];

export default function Welcome() {
  const { person, choose, giveConsent } = usePerson();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (!agreed || busy) return;
    setBusy(true);
    setError(null);
    try {
      let u = person;
      if (!u) {
        const list = await api.attendees();
        u = list[0] ?? null;
        if (!u) throw new Error(t.welcome.noAttendees);
        await choose(u);
      }
      await giveConsent(u.id);
      router.replace("/quests");
    } catch {
      setError(t.common.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 28 }}>
        <Text style={s.logo} accessibilityRole="header">trueGC</Text>

        <View style={{ gap: 14 }}>
          {t.welcome.steps.map((step, i) => (
            <View key={step} style={s.step}>
              <Badge name={STEP_ICONS[i]} color={i === 0 ? colors.accent : colors.raised} fg={i === 0 ? colors.onAccent : colors.text} size={48} />
              <Text style={s.stepText}>{step}</Text>
            </View>
          ))}
        </View>

        <View style={s.terms}>
          <H level="headline">{TERMS_TITLE}</H>
          {TERMS_POINTS.map((p, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <View style={s.bullet} />
              <Text style={s.point}>{p}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <Pressable
          onPress={() => setAgreed((a) => !a)}
          style={s.check}
          accessibilityRole="checkbox"
          accessibilityLabel={t.welcome.agree}
          accessibilityState={{ checked: agreed }}
        >
          <View style={[s.box, agreed && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            {agreed && <Feather name="check" size={18} color={colors.onAccent} />}
          </View>
          <Text style={s.checkText}>{t.welcome.agree}</Text>
        </Pressable>
        {!!error && (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }} accessibilityLiveRegion="polite">
            <Feather name="alert-circle" size={18} color={colors.text} />
            <Text style={[type.caption, { color: colors.text, flex: 1 }]}>{error}</Text>
          </View>
        )}
        <Button label={busy ? t.welcome.busy : t.welcome.continue} icon="arrow-right" onPress={start} disabled={!agreed || busy} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  logo: { ...type.hero, fontSize: 56, lineHeight: 60, color: colors.accent, marginTop: 24 },
  step: { flexDirection: "row", alignItems: "center", gap: 14 },
  stepText: { ...type.title, fontSize: 22, color: colors.text, flex: 1 },
  terms: { backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 12 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 9 },
  point: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.text, flex: 1 },
  footer: { padding: 20, paddingTop: 12, gap: 14, backgroundColor: colors.bg },
  check: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: TOUCH },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.text, alignItems: "center", justifyContent: "center" },
  checkText: { ...type.caption, fontSize: 14, lineHeight: 19, color: colors.text, flex: 1 },
});
