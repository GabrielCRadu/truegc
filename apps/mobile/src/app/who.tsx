import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Mark, Poster } from "../components/Poster";
import { Button, ErrorView, Loading, Popup, Title } from "../components/ui";
import { usePerson } from "../person";
import { TERMS_POINTS, TERMS_TITLE } from "../terms";
import { colors, fonts } from "../theme";
import type { User } from "../types";

export default function Who() {
  const { person, choose, hasConsent, giveConsent } = usePerson();
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<User | null>(null);
  const [agreed, setAgreed] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api.attendees().then(setUsers, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const done = async (u: User) => {
    await choose(u);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  // Nobody films without agreeing to the terms (image used as marketing material).
  const pick = (u: User) => {
    if (hasConsent(u.id)) return done(u);
    setAgreed(false);
    setPending(u);
  };

  const accept = async () => {
    if (!pending || !agreed) return;
    await giveConsent(pending.id);
    const u = pending;
    setPending(null);
    await done(u);
  };

  if (error) return <ErrorView message={error} onRetry={load} />;
  if (!users) return <Loading />;

  return (
    <SafeAreaView style={s.root}>
      <FlatList
        data={users}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ gap: 12, padding: 20 }}
        ListHeaderComponent={
          <Poster seed="who-is-filming" title={"Who's\nfilming?"} kicker="trueGC" height={260} titleSize={52} style={{ marginBottom: 12 }} />
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => pick(item)} style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}>
            <Mark seed={item.id} size={44} />
            <Text style={s.name}>{item.name}</Text>
            {person?.id === item.id && <Text style={s.current}>Current</Text>}
          </Pressable>
        )}
      />

      <Popup visible={!!pending} onClose={() => setPending(null)}>
        <Title style={{ fontSize: 28 }}>{TERMS_TITLE}</Title>
        <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 10 }}>
          {TERMS_POINTS.map((t, i) => (
            <View key={i} style={s.point}>
              <Text style={s.pointNum}>{i + 1}</Text>
              <Text style={s.pointText}>{t}</Text>
            </View>
          ))}
        </ScrollView>
        <Pressable onPress={() => setAgreed((a) => !a)} style={s.check} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }}>
          <View style={[s.box, agreed && s.boxOn]}>{agreed && <Text style={s.tick}>✓</Text>}</View>
          <Text style={s.checkText}>I agree that my clips, including my image and voice, can be used as marketing material</Text>
        </Pressable>
        <Button label="Continue" onPress={accept} disabled={!agreed} />
      </Popup>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: colors.card, borderRadius: 22, padding: 16 },
  name: { flex: 1, fontFamily: fonts.headingMedium, fontSize: 20, color: colors.text },
  current: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  point: { flexDirection: "row", gap: 12 },
  pointNum: { fontFamily: fonts.heading, fontSize: 18, color: colors.orange, width: 18 },
  pointText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text },
  check: { flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 4 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.text, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.text },
  tick: { color: "#000", fontSize: 16, fontFamily: fonts.bodyBold },
  checkText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 19, color: colors.text },
});
