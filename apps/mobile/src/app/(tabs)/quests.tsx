import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { QuestDetails } from "../../components/QuestDetails";
import { Body, ErrorView, Loading, Title } from "../../components/ui";
import { colors, fonts, type } from "../../theme";
import type { Campaign, Quest } from "../../types";
import { describeQuest, t } from "../../i18n";
import { useAccent } from "../../accent";

export default function Quests() {
  const A = useAccent();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<Quest | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.campaigns();
      cacheQuests(list);
      setCampaigns(list.filter((c) => c.quests.length > 0));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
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

  const join = () => {
    if (!open) return;
    const questId = open.id;
    setOpen(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={error} onRetry={load} />;
  if (!campaigns) return <Loading />;

  const sections = campaigns.map((c) => ({ id: c.id, title: c.name, data: c.quests }));

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(q) => q.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 }}
        ListHeaderComponent={<Text style={s.page} accessibilityRole="header">{t.quests.title}</Text>}
        ListEmptyComponent={<Body muted>{t.quests.empty}</Body>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        renderSectionHeader={({ section }) => (
          <View style={s.campaign}>
            <Text style={s.campaignName} accessibilityRole="header">{section.title}</Text>
            <Text style={s.count}>{t.quests.count(section.data.length)}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setOpen(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}. ${describeQuest(item)}`}
            accessibilityHint={t.common.join}
            style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.quest}>{item.title}</Text>
              {!!describeQuest(item) && (
                <Text style={s.hint} numberOfLines={2}>
                  {describeQuest(item)}
                </Text>
              )}
            </View>
            <View style={[s.join, { backgroundColor: A.accent }]} importantForAccessibility="no-hide-descendants">
              <Text style={[s.joinText, { color: A.onAccent }]}>{t.common.join}</Text>
            </View>
          </Pressable>
        )}
      />
      <QuestDetails quest={open} onClose={() => setOpen(null)} onJoin={join} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { ...type.display, color: colors.text, marginBottom: 4 },
  campaign: { marginTop: 28, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 2 },
  campaignName: { ...type.title, color: colors.text },
  count: { ...type.caption, color: colors.muted },
  card: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.line, minHeight: 72 },
  quest: { ...type.headline, color: colors.text },
  hint: { ...type.caption, fontFamily: fonts.body, color: colors.muted },
  join: { borderRadius: 999, paddingHorizontal: 16, minHeight: 36, justifyContent: "center" },
  joinText: { ...type.label },
});
