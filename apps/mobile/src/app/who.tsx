// Demo only: switch the person filming (from Profile > Switch). Not shown on
// entry; that is the welcome / future auth screen. A person who has not
// agreed to the terms on this phone is sent to the welcome screen first.
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Mark } from "../components/Poster";
import { ErrorView, Loading, Title } from "../components/ui";
import { usePerson } from "../person";
import { colors, fonts } from "../theme";
import type { User } from "../types";
import { t } from "../i18n";

export default function Who() {
  const { person, choose } = usePerson();
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.attendees().then(setUsers, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const pick = async (u: User) => {
    await choose(u);
    router.replace("/");
  };

  if (error) return <ErrorView message={error} onRetry={load} />;
  if (!users) return <Loading />;

  return (
    <SafeAreaView style={s.root}>
      <FlatList
        data={users}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ gap: 12, padding: 20 }}
        ListHeaderComponent={<Title style={{ fontSize: 34, marginBottom: 8 }}>{t.who.title}</Title>}
        renderItem={({ item }) => (
          <Pressable onPress={() => pick(item)} style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}>
            <Mark seed={item.id} size={44} />
            <Text style={s.name}>{item.name}</Text>
            {person?.id === item.id && <Text style={s.current}>{t.who.current}</Text>}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: colors.card, borderRadius: 22, padding: 16 },
  name: { flex: 1, fontFamily: fonts.headingMedium, fontSize: 20, color: colors.text },
  current: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
});
