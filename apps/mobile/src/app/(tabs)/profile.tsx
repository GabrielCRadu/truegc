import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Mark, Poster } from "../../components/Poster";
import { Body, Button, Chip, ErrorView, Loading, Popup, Title } from "../../components/ui";
import { usePerson } from "../../person";
import { colors, fonts, TOUCH, type } from "../../theme";
import type { Profile as ProfileData, ProfileVideoState } from "../../types";
import { t } from "../../i18n";
import { useAccent } from "../../accent";

type Video = ProfileData["videos"][number];

// The design has three states. A scored clip waits for the organiser's
// final cut, so it still reads as Checking until it is in the feed.
const STATE: Record<ProfileVideoState, { label: string; bg: string; text: string }> = {
  CHECKING: { label: t.profile.state.checking, bg: colors.graphite, text: colors.text },
  SCORED: { label: t.profile.state.checking, bg: colors.graphite, text: colors.text },
  IN_FEED: { label: t.profile.state.inFeed, bg: colors.paper, text: "#000" },
  REJECTED: { label: t.profile.state.rejected, bg: colors.grey, text: "#000" },
};

export default function Profile() {
  const A = useAccent();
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
        contentContainerStyle={{ padding: 20, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        ListHeaderComponent={
          <View style={{ marginBottom: 14 }}>
            <Poster seed={data.user.id} title={data.user.name} kicker={t.quests.count(data.questCount)} height={200} titleSize={46} />
            <Pressable onPress={() => router.push("/settings")} hitSlop={12} style={s.gear} accessibilityLabel={t.settings.title}>
              <Feather name="settings" size={20} color={colors.text} />
            </Pressable>
          </View>
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <Body muted>{t.profile.empty}</Body>
            <Button label={t.profile.toQuests} onPress={() => router.navigate("/quests")} />
          </View>
        }
        renderItem={({ item }) => {
          const st = item.state === "IN_FEED" ? { ...STATE.IN_FEED, bg: A.accent, text: A.onAccent } : STATE[item.state];
          return (
            <Pressable
              disabled={item.state !== "REJECTED"}
              onPress={() => setRejected(item)}
              accessibilityRole={item.state === "REJECTED" ? "button" : "text"}
              accessibilityLabel={`${item.questTitle}, ${st.label}`}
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
        <Title style={{ fontSize: 26 }}>{t.profile.rejectedTitle}</Title>
        <Body>{rejected?.submission.rejectReason || t.profile.rejectedFallback}</Body>
        <Button label={t.profile.filmAgain} onPress={filmAgain} />
      </Popup>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  gear: { position: "absolute", top: 12, right: 12, width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: "rgba(9,9,11,0.75)", alignItems: "center", justifyContent: "center" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16, minHeight: 72 },
  quest: { ...type.headline, fontSize: 18, color: colors.text },
  empty: { gap: 16, marginTop: 8 },
});
