import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Badge, Button, ErrorView, H, Loading, P, Sheet, type IconName } from "../../components/ui";
import { rejectText, t } from "../../i18n";
import { usePerson } from "../../person";
import { colors, type } from "../../theme";
import type { Profile as ProfileData, ProfileVideoState } from "../../types";

type Video = ProfileData["videos"][number];

const STATE: Record<ProfileVideoState, { label: string; hint: string; icon: IconName; color: string; fg: string }> = {
  CHECKING: { label: t.profile.state.checking, hint: t.profile.stateHint.checking, icon: "clock", color: colors.raised, fg: colors.text },
  SCORED: { label: t.profile.state.accepted, hint: t.profile.stateHint.accepted, icon: "check", color: colors.surface, fg: colors.text },
  IN_FEED: { label: t.profile.state.inFeed, hint: t.profile.stateHint.inFeed, icon: "star", color: colors.accent, fg: colors.onAccent },
  REJECTED: { label: t.profile.state.rejected, hint: t.profile.stateHint.rejected, icon: "x", color: colors.raised, fg: colors.text },
};

export default function Profile() {
  const { person } = usePerson();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rejected, setRejected] = useState<Video | null>(null);

  const load = useCallback(async () => {
    if (!person) return;
    try {
      setData(await api.profile(person.id));
      setError(false);
    } catch {
      setError(true);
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
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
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

  if (error && !data) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!data || !person) return <Loading />;

  const n = (st: ProfileVideoState) => data.videos.filter((v) => v.state === st).length;
  const stats = [
    { value: data.videos.length, label: t.profile.sent },
    { value: n("IN_FEED"), label: t.profile.inFeed },
    { value: n("REJECTED"), label: t.profile.rejected },
  ];

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <FlatList
        data={data.videos}
        keyExtractor={(v) => v.submission.id}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
        ListHeaderComponent={
          <View style={{ gap: 20, marginBottom: 28 }}>
            <View style={s.who}>
              <View style={s.avatar}>
                <Text style={s.initial}>{data.user.name.charAt(0).toUpperCase()}</Text>
              </View>
              <H level="display" style={{ flex: 1 }}>{data.user.name}</H>
            </View>
            <View style={s.stats} accessible accessibilityLabel={stats.map((x) => `${x.value} ${x.label}`).join(", ")}>
              {stats.map((x) => (
                <View key={x.label} style={s.stat}>
                  <Text style={s.statValue}>{x.value}</Text>
                  <Text style={s.statLabel}>{x.label}</Text>
                </View>
              ))}
            </View>
            {data.videos.length > 0 && <H level="headline">{t.profile.clips}</H>}
          </View>
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <Badge name="video" color={colors.raised} fg={colors.accent} size={72} />
            <P muted style={{ textAlign: "center" }}>{t.profile.empty}</P>
            <Button label={t.profile.toQuests} icon="target" onPress={() => router.navigate("/quests")} style={{ alignSelf: "stretch" }} />
          </View>
        }
        renderItem={({ item }) => {
          const st = STATE[item.state];
          const tappable = item.state === "REJECTED";
          return (
            <Pressable
              disabled={!tappable}
              onPress={() => setRejected(item)}
              accessibilityRole={tappable ? "button" : "text"}
              accessibilityLabel={`${item.questTitle}. ${st.label}. ${st.hint}`}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.raised }]}
            >
              <View style={st.color === colors.surface ? s.outline : undefined}>
                <Badge name={st.icon} color={st.color} fg={st.fg} size={44} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[type.headline, { fontSize: 18, color: colors.text }]} numberOfLines={1}>{item.questTitle}</Text>
                <Text style={[type.label, { color: colors.text }]}>{st.label}</Text>
                <Text style={[type.caption, { color: colors.muted }]} numberOfLines={1}>
                  {item.campaignName ? `${item.campaignName} · ${st.hint}` : st.hint}
                </Text>
              </View>
              {tappable && <Feather name="chevron-right" size={22} color={colors.muted} />}
            </Pressable>
          );
        }}
      />
      <Sheet visible={!!rejected} onClose={() => setRejected(null)}>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <Badge name="x" color={colors.raised} size={52} />
          <H level="title" style={{ flex: 1 }}>{t.profile.rejectedTitle}</H>
        </View>
        <P>{rejectText(rejected?.submission.rejectReason)}</P>
        <Button label={t.profile.filmAgain} icon="video" onPress={filmAgain} />
      </Sheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  who: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  initial: { ...type.title, color: colors.onAccent },
  stats: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14 },
  statValue: { ...type.display, color: colors.text },
  statLabel: { ...type.caption, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.surface, borderRadius: 18, padding: 14, minHeight: 80 },
  outline: { borderRadius: 22, borderWidth: 1.5, borderColor: colors.text, margin: -1.5 },
  empty: { alignItems: "center", gap: 14, backgroundColor: colors.surface, borderRadius: 20, padding: 24 },
});
