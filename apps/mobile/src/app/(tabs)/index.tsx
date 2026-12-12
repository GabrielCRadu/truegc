import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { FeedVideo } from "../../components/FeedVideo";
import { Badge, Button, ErrorView, H, Loading, OfflineNote } from "../../components/ui";
import { t } from "../../i18n";
import { colors } from "../../theme";
import type { FeedItem } from "../../types";

export default function Feed() {
  const { width, height } = useWindowDimensions();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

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
        extraData={activeId}
        initialNumToRender={2}
        windowSize={3}
        keyExtractor={(i) => i.cutId}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={{ height: 28 }} />}
        ListHeaderComponent={<OfflineNote visible={error} />}
        ListEmptyComponent={
          <View style={s.empty}>
            <Badge name="film" color={colors.accent} fg={colors.onAccent} size={96} />
            <H level="title" style={{ textAlign: "center" }}>{t.feed.emptyTitle}</H>
            <Button label={t.feed.toQuests} icon="target" onPress={() => router.navigate("/quests")} style={{ alignSelf: "stretch" }} />
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
        renderItem={({ item }) => (
          <FeedVideo item={item} width={width - 32} maxHeight={height - 260} active={activeId === item.cutId} onPlay={() => setActiveId(item.cutId)} />
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, paddingHorizontal: 8 },
});
