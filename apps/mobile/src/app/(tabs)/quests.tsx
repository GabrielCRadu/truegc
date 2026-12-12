// Quests set like a festival lineup: each campaign is a bill, its quests the
// acts, in big condensed type that steps down line by line. Tap a line to
// open its ticket.
import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccent } from "../../accent";
import { api, cacheQuests } from "../../api";
import { QuestDetails } from "../../components/QuestDetails";
import { Body, ErrorView, Loading } from "../../components/ui";
import { describeQuest, t } from "../../i18n";
import { colors, fonts } from "../../theme";
import type { Campaign, Quest } from "../../types";

const SIZES = [54, 44, 38, 34];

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
    <SafeAreaView edges={["top"]} style={s.root}>
      <SectionList
        sections={sections}
        keyExtractor={(q) => q.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        ListHeaderComponent={<Text style={s.page}>{t.quests.title}</Text>}
        ListEmptyComponent={<Body muted>{t.quests.empty}</Body>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        renderSectionHeader={({ section }) => (
          <View style={s.bill}>
            <View style={[s.billBar, { backgroundColor: A.accent }]} />
            <Text style={s.billName}>{section.title}</Text>
            <Text style={s.billCount}>{t.quests.count(section.data.length)}</Text>
          </View>
        )}
        renderSectionFooter={() => <View style={{ height: 28 }} />}
        renderItem={({ item, index }) => {
          const size = SIZES[Math.min(index, SIZES.length - 1)]!;
          return (
            <Pressable onPress={() => setOpen(item)} style={({ pressed }) => [s.act, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.actName, { fontSize: size, lineHeight: size * 1.1 }]}>{item.title}</Text>
                <Text style={s.actDesc} numberOfLines={2}>
                  {describeQuest(item)}
                </Text>
              </View>
              <View style={[s.plus, { backgroundColor: A.accent }]}>
                <Feather name="plus" size={22} color={A.onAccent} />
              </View>
            </Pressable>
          );
        }}
      />
      <QuestDetails quest={open} onClose={() => setOpen(null)} onJoin={join} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { fontFamily: fonts.display, fontSize: 64, lineHeight: 72, color: colors.text, textTransform: "uppercase", marginTop: 8, marginBottom: 18 },
  bill: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  billBar: { width: 22, height: 6, borderRadius: 3 },
  billName: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text },
  billCount: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  act: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  actName: { fontFamily: fonts.display, color: colors.text, textTransform: "uppercase" },
  actDesc: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted, marginTop: 2 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
