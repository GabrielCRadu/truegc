// Entry screen. Real sign-in / sign-up goes here later; it must keep the
// terms step (no account without agreeing to the image-use terms).
// Demo: Continue signs in as the current demo person, or the first attendee.
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Poster } from "../components/Poster";
import { Body, Button, Title } from "../components/ui";
import { usePerson } from "../person";
import { TERMS_POINTS, TERMS_TITLE } from "../terms";
import { colors, fonts } from "../theme";
import { t } from "../i18n";
import { useAccent } from "../accent";

export default function Welcome() {
  const A = useAccent();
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
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <Poster seed="who-is-filming" title={t.welcome.poster} kicker="trueGC" height={260} titleSize={52} />
        <Title style={{ fontSize: 26 }}>{TERMS_TITLE}</Title>
        <View style={{ gap: 10 }}>
          {TERMS_POINTS.map((t, i) => (
            <View key={i} style={s.point}>
              <Text style={[s.pointNum, { color: A.accent }]}>{i + 1}</Text>
              <Text style={s.pointText}>{t}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={s.footer}>
        <Pressable
          onPress={() => setAgreed((a) => !a)}
          style={s.check}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
        >
          <View style={[s.box, agreed && { backgroundColor: A.accent, borderColor: A.accent }]}>{agreed && <Text style={[s.tick, { color: A.onAccent }]}>✓</Text>}</View>
          <Text style={s.checkText}>{t.welcome.agree}</Text>
        </Pressable>
        {!!error && <Body style={{ color: colors.paper }}>{error}</Body>}
        <Button label={busy ? t.welcome.busy : t.welcome.continue} onPress={start} disabled={!agreed || busy} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  point: { flexDirection: "row", gap: 12 },
  pointNum: { fontFamily: fonts.heading, fontSize: 18, width: 18 },
  pointText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text },
  footer: { padding: 20, paddingTop: 12, gap: 14, borderTopWidth: 1, borderTopColor: colors.line },
  check: { flexDirection: "row", gap: 12, alignItems: "center" },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.text, alignItems: "center", justifyContent: "center" },
  tick: { fontSize: 16, fontFamily: fonts.bodyBold },
  checkText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 19, color: colors.text },
});
