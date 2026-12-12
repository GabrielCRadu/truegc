import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { FeedVideo } from "../../components/FeedVideo";
import { Badge, Button, ErrorView, H, Loading, P } from "../../components/ui";
import { t } from "../../i18n";
import { colors } from "../../theme";
import type { FeedItem } from "../../types";

export default function Feed() {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.feed());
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

  if (error && !items) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!items) return <Loading />;

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.cutId}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={{ height: 28 }} />}
        ListHeaderComponent={
          <View style={s.head}>
            <H level="display">{t.feed.title}</H>
            <P muted>{t.feed.sub}</P>
          </View>
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <Badge name="film" color={colors.raised} fg={colors.accent} size={72} />
            <H level="title" style={{ textAlign: "center" }}>{t.feed.emptyTitle}</H>
            <P muted style={{ textAlign: "center" }}>{t.feed.emptyBody}</P>
            <Button label={t.feed.toQuests} icon="target" onPress={() => router.navigate("/quests")} style={{ alignSelf: "stretch" }} />
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
        renderItem={({ item }) => <FeedVideo item={item} width={width - 32} />}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  head: { gap: 6, paddingHorizontal: 4, marginBottom: 24 },
  empty: { alignItems: "center", gap: 14, backgroundColor: colors.surface, borderRadius: 20, padding: 24 },
});
