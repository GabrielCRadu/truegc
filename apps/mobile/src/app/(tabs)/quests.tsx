import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { QuestSheet } from "../../components/QuestSheet";
import { Ticket } from "../../components/Ticket";
import { ErrorView, H, Loading, OfflineNote, P } from "../../components/ui";
import { t } from "../../i18n";
import { usePerson } from "../../person";
import { colors, RADIUS, SHADOW, type } from "../../theme";
import type { Campaign, Quest } from "../../types";

export default function Quests() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<Quest | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  // Which campaigns are unfolded. The tab stays mounted, so this survives switching.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setUnfolded((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const { person } = usePerson();
  const leaving = useRef(false); // a double tap must not open two cameras

  const load = useCallback(async () => {
    try {
      const list = await api.campaigns();
      cacheQuests(list);
      setCampaigns(list.filter((c) => c.quests.length > 0));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      load();
      if (!person) return;
      // Only for the check marks: the list works without it.
      api.profile(person.id).then(
        (p) => setDone(new Set(p.videos.filter((v) => v.state !== "REJECTED").map((v) => v.submission.questId))),
        () => {},
      );
    }, [load, person]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const film = () => {
    if (!open || leaving.current) return;
    leaving.current = true;
    const questId = open.id;
    setOpen(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!campaigns) return <Loading />;

  // A folded campaign keeps its title and hands the list no quests.
  const sections = campaigns.map((c) => ({ id: c.id, title: c.name, quests: c.quests, data: unfolded.has(c.id) ? c.quests : [] }));

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <SectionList
        sections={sections}
        keyExtractor={(q) => q.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={<OfflineNote visible={error} />}
        ListEmptyComponent={<P muted>{t.quests.empty}</P>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
        renderSectionHeader={({ section }) => {
          const open = unfolded.has(section.id);
          const sent = section.quests.filter((q) => done.has(q.id)).length;
          return (
            <Pressable
              onPress={() => toggle(section.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${section.title}. ${t.quests.count(section.quests.length)}`}
              style={({ pressed }) => [s.campaign, pressed && { backgroundColor: colors.raised }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <H level="title">{section.title}</H>
                <Text style={[type.caption, { color: colors.muted }]}>
                  {t.quests.count(section.quests.length)}
                  {sent > 0 ? ` · ${t.quests.progress(sent, section.quests.length)}` : ""}
                </Text>
              </View>
              <View style={s.chevron}>
                <Feather name={open ? "chevron-up" : "chevron-down"} size={24} color={colors.onAccent} />
              </View>
            </Pressable>
          );
        }}
        extraData={[done, unfolded]}
        renderItem={({ item }) => <Ticket quest={item} done={done.has(item.id)} onPress={() => setOpen(item)} />}
      />
      <QuestSheet quest={open} onClose={() => setOpen(null)} onFilm={film} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  campaign: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12, marginBottom: 12, padding: 18, borderRadius: RADIUS.block, backgroundColor: colors.surface, boxShadow: SHADOW },
  chevron: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
});
