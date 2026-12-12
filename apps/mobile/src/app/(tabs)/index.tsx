import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { FeedVideo } from "../../components/FeedVideo";
import { Body, Button, ErrorView, Loading, Title } from "../../components/ui";
import { colors } from "../../theme";
import type { FeedItem } from "../../types";
import { t } from "../../i18n";

export default function Feed() {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.feed());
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

  if (error && !items) return <ErrorView message={error} onRetry={load} />;
  if (!items) return <Loading />;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.cutId}
        contentContainerStyle={{ padding: 20, gap: 32 }}
        ListHeaderComponent={<Title style={{ fontSize: 40, lineHeight: 44 }}>{t.feed.title}</Title>}
        ListEmptyComponent={
          <View style={{ gap: 16, marginTop: 8 }}>
            <Title>{t.feed.emptyTitle}</Title>
            <Body muted>{t.feed.emptyKicker}</Body>
            <Button label={t.profile.toQuests} onPress={() => router.navigate("/quests")} />
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
        renderItem={({ item }) => <FeedVideo item={item} width={width - 40} />}
      />
    </SafeAreaView>
  );
}
