import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { ErrorView, Loading, Title } from "../components/ui";
import { usePerson } from "../person";
import { colors, fonts } from "../theme";
import type { User } from "../types";

const SHAPES = [colors.blue, colors.orange, colors.cream, colors.amber];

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
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  if (error) return <ErrorView message={error} onRetry={load} />;
  if (!users) return <Loading />;

  return (
    <SafeAreaView style={s.root}>
      <Title style={s.title}>Who's filming?</Title>
      <FlatList
        data={users}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ gap: 12, padding: 20 }}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => pick(item)}
            style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}
          >
            <View
              style={[
                s.shape,
                { backgroundColor: SHAPES[index % SHAPES.length], borderRadius: index % 2 ? 6 : 22 },
              ]}
            />
            <Text style={s.name}>{item.name}</Text>
            {person?.id === item.id && <Text style={s.current}>Current</Text>}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  title: { paddingHorizontal: 20, paddingTop: 24 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
  },
  shape: { width: 44, height: 44 },
  name: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 18, color: colors.text },
  current: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
});
