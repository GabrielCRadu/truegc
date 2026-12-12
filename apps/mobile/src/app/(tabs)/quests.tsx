import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { QuestSheet } from "../../components/QuestSheet";
import { Ticket } from "../../components/Ticket";
import { ErrorView, H, Loading, P } from "../../components/ui";
import { t } from "../../i18n";
import { colors, type } from "../../theme";
import type { Campaign, Quest } from "../../types";

export default function Quests() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<Quest | null>(null);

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
      load();
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const film = () => {
    if (!open) return;
    const questId = open.id;
    setOpen(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!campaigns) return <Loading />;

  const sections = campaigns.map((c) => ({ id: c.id, title: c.name, data: c.quests }));

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <SectionList
        sections={sections}
        keyExtractor={(q) => q.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={
          <View style={s.head}>
            <H level="display">{t.quests.title}</H>
            <P muted>{t.quests.sub}</P>
          </View>
        }
        ListEmptyComponent={<P muted>{t.quests.empty}</P>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
        renderSectionHeader={({ section }) => (
          <View style={s.campaign}>
            <H level="title" style={{ flex: 1 }}>{section.title}</H>
            <Text style={s.count}>{t.quests.count(section.data.length)}</Text>
          </View>
        )}
        renderItem={({ item }) => <Ticket quest={item} onPress={() => setOpen(item)} />}
      />
      <QuestSheet quest={open} onClose={() => setOpen(null)} onFilm={film} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  head: { gap: 6, paddingHorizontal: 4 },
  campaign: { flexDirection: "row", alignItems: "baseline", gap: 12, marginTop: 32, marginBottom: 14, paddingHorizontal: 4 },
  count: { ...type.caption, color: colors.muted },
});
