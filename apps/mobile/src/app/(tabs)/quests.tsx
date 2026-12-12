import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { Poster } from "../../components/Poster";
import { QuestDetails } from "../../components/QuestDetails";
import { Body, ErrorView, Loading, Title } from "../../components/ui";
import { colors, fonts } from "../../theme";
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
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListHeaderComponent={<Title style={{ fontSize: 40 }}>{t.quests.title}</Title>}
        ListEmptyComponent={<Body muted>{t.quests.empty}</Body>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        renderSectionHeader={({ section }) => (
          <Poster
            seed={section.id}
            title={section.title}
            kicker={t.quests.count(section.data.length)}
            style={{ marginTop: 18, marginBottom: 4 }}
          />
        )}
        renderItem={({ item, index }) => (
          <Pressable onPress={() => setOpen(item)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
            <Text style={[s.num, { color: A.accent }]}>{String(index + 1).padStart(2, "0")}</Text>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.quest}>{item.title}</Text>
              {!!describeQuest(item) && (
                <Text style={s.hint} numberOfLines={2}>
                  {describeQuest(item)}
                </Text>
              )}
            </View>
            <View style={s.join}>
              <Text style={s.joinText}>{t.common.join}</Text>
            </View>
          </Pressable>
        )}
      />
      <QuestDetails quest={open} onClose={() => setOpen(null)} onJoin={join} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: colors.card, borderRadius: 22, padding: 18 },
  num: { fontFamily: fonts.heading, fontSize: 28, width: 40 },
  quest: { fontFamily: fonts.headingMedium, fontSize: 19, color: colors.text },
  hint: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  join: { backgroundColor: colors.text, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  joinText: { fontFamily: fonts.bodyBold, fontSize: 14, color: "#000" },
});
