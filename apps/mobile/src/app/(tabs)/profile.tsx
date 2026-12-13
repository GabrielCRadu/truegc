import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, ApiError } from "../../api";
import { ClipPlayer } from "../../components/ClipPlayer";
import { Badge, Button, ErrorView, H, OfflineNote, P, Sheet, type IconName } from "../../components/ui";
import { ProfileSkeleton } from "../../components/Skeleton";
import { rejectText, t } from "../../i18n";
import { saveJoin } from "../../joins";
import { usePerson } from "../../person";
import { colors, RADIUS, SHADOW, TOUCH, type } from "../../theme";
import type { Profile as ProfileData, ProfileVideoState } from "../../types";

type Video = ProfileData["videos"][number];

// Monochrome stamps: the fill and the border tell the states apart, with icon and word.
const STATE: Record<ProfileVideoState, { label: string; icon: IconName; stamp: ViewStyle; fg: string }> = {
  CHECKING: { label: t.profile.state.checking, icon: "clock", stamp: { backgroundColor: colors.raised, borderColor: colors.raised }, fg: colors.text },
  SCORED: { label: t.profile.state.accepted, icon: "check", stamp: { borderColor: colors.accent }, fg: colors.accent },
  IN_FEED: { label: t.profile.state.inFeed, icon: "star", stamp: { backgroundColor: colors.accent, borderColor: colors.accent }, fg: colors.onAccent },
  REJECTED: { label: t.profile.state.rejected, icon: "x", stamp: { borderColor: colors.text, borderStyle: "dashed" }, fg: colors.text },
};

const two = (n: number) => String(n).padStart(2, "0");
/** "12.12, 18:30" in the phone's time zone. */
const when = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}, ${two(d.getHours())}:${two(d.getMinutes())}`;
};

export default function Profile() {
  const { person, terms, choose } = usePerson();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<Video | null>(null);
  const [showTerms, setShowTerms] = useState(false);

  const load = useCallback(async () => {
    if (!person) return;
    try {
      setData(await api.profile(person.id));
      setError(false);
    } catch (e) {
      // The account no longer exists on the server: start over.
      if (e instanceof ApiError && e.status === 404) return choose(null);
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

  // The refused clip gave the place back: filming again takes one again.
  const filmAgain = async () => {
    if (!open || !person) return;
    const questId = open.submission.questId;
    setOpen(null);
    await saveJoin(person.id, questId);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !data) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!data || !person) return <ProfileSkeleton />;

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
            <OfflineNote visible={error} />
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
            <Badge name="video" color={colors.accent} fg={colors.onAccent} size={96} />
            <P muted style={{ textAlign: "center" }}>{t.profile.empty}</P>
            <Button label={t.profile.toQuests} icon="target" onPress={() => router.navigate("/quests")} style={{ alignSelf: "stretch" }} />
          </View>
        }
        ListFooterComponent={
          <View style={{ gap: 16, marginTop: 24 }}>
            <Button label={t.saved.title} kind="secondary" icon="smartphone" onPress={() => router.push("/saved")} />
            {terms ? (
              <Pressable onPress={() => setShowTerms(true)} style={s.terms} accessibilityRole="button">
                <Feather name="file-text" size={18} color={colors.muted} />
                <Text style={[type.label, { color: colors.muted }]}>{t.profile.terms}</Text>
              </Pressable>
            ) : undefined}
          </View>
        }
        renderItem={({ item }) => {
          const st = STATE[item.state];
          return (
            <Pressable
              onPress={() => setOpen(item)}
              accessibilityRole="button"
              accessibilityHint={t.profile.watch}
              accessibilityLabel={`${item.questTitle}. ${st.label}`}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.raised }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[type.headline, { color: colors.text }]} numberOfLines={1}>{item.questTitle}</Text>
                <Text style={[type.caption, { color: colors.muted }]} numberOfLines={1}>
                  {[when(item.submission.createdAt), item.campaignName].filter(Boolean).join("  ")}
                </Text>
              </View>
              <View style={[s.stamp, st.stamp]}>
                <Feather name={st.icon} size={14} color={st.fg} />
                <Text style={[type.caption, { color: st.fg }]}>{st.label}</Text>
              </View>
            </Pressable>
          );
        }}
      />
      <Sheet visible={!!open} onClose={() => setOpen(null)}>
        {open && (
          <>
            <View style={{ gap: 4 }}>
              <H level="title">{open.questTitle}</H>
              <Text style={[type.label, { color: colors.muted }]}>{STATE[open.state].label}</Text>
            </View>
            <ClipPlayer key={open.submission.id} submissionId={open.submission.id} />
            {open.state === "REJECTED" && (
              <>
                <P>{rejectText(open.submission.rejectReason)}</P>
                <P muted>{t.quests.joinPlace}</P>
                <Button label={t.quests.joinFilm} icon="user-plus" onPress={filmAgain} />
              </>
            )}
          </>
        )}
      </Sheet>
      <Sheet visible={showTerms} onClose={() => setShowTerms(false)}>
        {terms && (
          <>
            <H level="title">{terms.title}</H>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
              {terms.points.map((p, i) => (
                <P key={i}>{p}</P>
              ))}
            </ScrollView>
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  who: { flexDirection: "row", alignItems: "center", gap: 16 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  initial: { ...type.title, color: colors.onAccent },
  stamp: { flexDirection: "row", alignItems: "center", gap: 8, height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1.5 },
  stats: { flexDirection: "row", backgroundColor: colors.brand, borderRadius: RADIUS.block, padding: 20, boxShadow: SHADOW },
  stat: { flex: 1 },
  statValue: { ...type.display, color: colors.onBrand },
  statLabel: { ...type.caption, color: "#B8B8BE" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, borderRadius: RADIUS.block, padding: 16, minHeight: 80, boxShadow: SHADOW },
  terms: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: TOUCH, marginTop: 20 },
  empty: { alignItems: "center", gap: 16, paddingTop: 24, paddingHorizontal: 8 },
});
