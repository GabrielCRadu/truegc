// Entry screen. Real sign-in / sign-up goes here later; it must keep the
// terms step (no account without agreeing to the image-use terms).
// The terms text comes from the database. Until there is sign-in, the button
// signs in as the current person, or the first attendee on the server.
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Button, ErrorView, H, Loading } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { colors, TOUCH, type } from "../theme";

export default function Welcome() {
  const { person, choose, giveConsent, terms, termsFailed, loadTerms } = usePerson();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [nudge, setNudge] = useState(false);

  if (!terms) return termsFailed ? <ErrorView message={t.common.network} onRetry={loadTerms} /> : <Loading />;

  const start = async () => {
    if (busy) return;
    if (!agreed) return setNudge(true);
    setBusy(true);
    setError(false);
    try {
      let u = person;
      if (!u) {
        u = (await api.attendees())[0] ?? null;
        if (!u) throw new Error("no attendee");
        await choose(u);
      }
      await giveConsent(u.id);
      router.replace("/quests");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 28 }}>
        <View style={s.poster}>
          <Text style={s.logo} accessibilityRole="header">trueGC</Text>
        </View>
        <View style={s.terms}>
          <H level="headline">{terms.title}</H>
          {terms.points.map((p, i) => (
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
          style={[s.check, nudge && !agreed && s.checkNudge]}
          accessibilityRole="checkbox"
          accessibilityLabel={terms.agree}
          accessibilityState={{ checked: agreed }}
        >
          <View style={[s.box, agreed && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            {agreed && <Feather name="check" size={18} color={colors.onAccent} />}
          </View>
          <Text style={s.checkText}>{terms.agree}</Text>
        </Pressable>
        {error && (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }} accessibilityLiveRegion="polite">
            <Feather name="alert-circle" size={18} color={colors.text} />
            <Text style={[type.caption, { color: colors.text, flex: 1 }]}>{t.common.network}</Text>
          </View>
        )}
        <Button label={busy ? t.welcome.busy : t.welcome.continue} icon="arrow-right" onPress={start} disabled={busy} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  poster: { backgroundColor: colors.text, borderRadius: 28, minHeight: 200, justifyContent: "flex-end", padding: 24, marginTop: 8 },
  logo: { ...type.hero, fontSize: 72, lineHeight: 76, color: colors.onAccent },
  terms: { backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 12 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text, marginTop: 9 },
  point: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.text, flex: 1 },
  footer: { padding: 20, paddingTop: 12, gap: 14, backgroundColor: colors.bg },
  check: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: TOUCH },
  checkNudge: { borderWidth: 2, borderColor: colors.text, borderRadius: 14, padding: 10 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.text, alignItems: "center", justifyContent: "center" },
  checkText: { ...type.caption, fontSize: 14, lineHeight: 19, color: colors.text, flex: 1 },
});
