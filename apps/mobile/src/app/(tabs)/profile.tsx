import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Body, Button, Chip, ErrorView, Loading, Popup, Title } from "../../components/ui";
import { usePerson } from "../../person";
import { colors, fonts } from "../../theme";
import type { Profile as ProfileData, ProfileVideoState } from "../../types";

type Video = ProfileData["videos"][number];

const STATE: Record<ProfileVideoState, { label: string; bg: string; text: string }> = {
  CHECKING: { label: "Checking", bg: colors.amber, text: "#000" },
  SCORED: { label: "Scored", bg: colors.cream, text: "#000" },
  IN_FEED: { label: "In feed", bg: colors.blue, text: colors.text },
  REJECTED: { label: "Rejected", bg: colors.red, text: "#000" },
};

export default function Profile() {
  const { person } = usePerson();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rejected, setRejected] = useState<Video | null>(null);

  const load = useCallback(async () => {
    if (!person) return;
    try {
      setData(await api.profile(person.id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [person]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      load();
      return () => setFocused(false);
    }, [load]),
  );

  // Poll every 5 s while this tab is open and something is still being checked.
  const checking = !!data?.videos.some((v) => v.state === "CHECKING");
  useEffect(() => {
    if (!focused || !checking) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [focused, checking, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const filmAgain = () => {
    if (!rejected) return;
    const questId = rejected.submission.questId;
    setRejected(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !data) return <ErrorView message={error} onRetry={load} />;
  if (!data || !person) return <Loading />;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={data.videos}
        keyExtractor={(v) => v.submission.id}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        ListHeaderComponent={
          <View style={s.header}>
            <View style={s.avatar} />
            <View style={{ flex: 1 }}>
              <Title>{data.user.name}</Title>
              <Body muted>
                {data.questCount} {data.questCount === 1 ? "quest" : "quests"}
              </Body>
            </View>
            <Pressable onPress={() => router.push("/who")} hitSlop={12}>
              <Text style={s.switch}>Switch</Text>
            </Pressable>
          </View>
        }
        ListEmptyComponent={<Body muted>No videos yet</Body>}
        renderItem={({ item }) => {
          const st = STATE[item.state];
          return (
            <Pressable
              disabled={item.state !== "REJECTED"}
              onPress={() => setRejected(item)}
              style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.quest}>{item.questTitle}</Text>
                {!!item.campaignName && <Body muted style={{ fontSize: 14 }}>{item.campaignName}</Body>}
              </View>
              <Chip label={st.label} color={st.bg} textColor={st.text} />
            </Pressable>
          );
        }}
      />
      <Popup visible={!!rejected} onClose={() => setRejected(null)}>
        <Title style={{ fontSize: 26 }}>Rejected</Title>
        <Body>{rejected?.submission.rejectReason || "This clip could not be used."}</Body>
        <Button label="Film again" onPress={filmAgain} />
      </Popup>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 20 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.orange },
  switch: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.muted },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 18 },
  quest: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text },
});
