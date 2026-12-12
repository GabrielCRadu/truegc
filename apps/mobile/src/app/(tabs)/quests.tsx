import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { QuestDetails, ROLE_COLORS } from "../../components/QuestDetails";
import { Body, Chip, ErrorView, Loading, Title } from "../../components/ui";
import { colors, fonts } from "../../theme";
import type { Campaign, Quest } from "../../types";

export default function Quests() {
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

  const sections = campaigns.map((c) => ({ title: c.name, data: c.quests }));

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(q) => q.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListHeaderComponent={<Title>Quests</Title>}
        ListEmptyComponent={<Body muted>No quests yet</Body>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        renderSectionHeader={({ section }) => <Text style={s.campaign}>{section.title}</Text>}
        renderItem={({ item }) => {
          const role = item.role ? ROLE_COLORS[item.role] : undefined;
          return (
            <Pressable onPress={() => setOpen(item)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
              <View style={{ flex: 1, gap: 8 }}>
                {role && <Chip label={role.label} color={role.bg} textColor={role.text} />}
                <Text style={s.quest}>{item.title}</Text>
              </View>
              <Text style={s.arrow}>{">"}</Text>
            </Pressable>
          );
        }}
      />
      <QuestDetails quest={open} onClose={() => setOpen(null)} onJoin={join} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  campaign: { fontFamily: fonts.headingMedium, fontSize: 20, color: colors.text, marginTop: 20, marginBottom: 4 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card, borderRadius: 20, padding: 18 },
  quest: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.text },
  arrow: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.muted, marginLeft: 12 },
});
