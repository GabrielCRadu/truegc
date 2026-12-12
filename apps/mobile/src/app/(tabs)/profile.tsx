import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Mark, Poster } from "../../components/Poster";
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
          <Poster
            seed={data.user.id}
            title={data.user.name}
            kicker={`${data.questCount} ${data.questCount === 1 ? "quest" : "quests"}`}
            height={200}
            titleSize={46}
            style={{ marginBottom: 14 }}
          >
            <Pressable onPress={() => router.push("/who")} hitSlop={12} style={s.switchBtn}>
              <Text style={s.switch}>Switch</Text>
            </Pressable>
          </Poster>
        }
        ListEmptyComponent={<Body muted style={{ textAlign: "center", marginTop: 24 }}>No videos yet</Body>}
        renderItem={({ item }) => {
          const st = STATE[item.state];
          return (
            <Pressable
              disabled={item.state !== "REJECTED"}
              onPress={() => setRejected(item)}
              style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}
            >
              <Mark seed={item.submission.questId} size={40} />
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
  switchBtn: { alignSelf: "flex-start", backgroundColor: "#09090B", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginTop: 6 },
  switch: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.text },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 18 },
  quest: { fontFamily: fonts.headingMedium, fontSize: 18, color: colors.text },
});
