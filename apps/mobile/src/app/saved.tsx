// Clips still on the phone: pick one and send it again.
import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { setClip } from "../clip";
import { Button, H, Loading, P, Sheet } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { suggestQuest } from "../saved";
import { listSavedClips, type SavedClip } from "../savedFiles";
import { colors, RADIUS, SHADOW, TOUCH, type } from "../theme";
import type { Profile, Quest } from "../types";

const two = (n: number) => String(n).padStart(2, "0");
const when = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}, ${two(d.getHours())}:${two(d.getMinutes())}`;
};

export default function Saved() {
  const { person } = usePerson();
  const [clips, setClips] = useState<SavedClip[] | null>(null);
  const [videos, setVideos] = useState<Profile["videos"]>([]);
  const [quests, setQuests] = useState<Quest[]>([]);
  const [picked, setPicked] = useState<SavedClip | null>(null);

  useFocusEffect(
    useCallback(() => {
      listSavedClips().then(setClips);
      // Without a connection the clips still show; only the quest names wait.
      api.campaigns().then(
        (list) => setQuests(list.flatMap((c) => c.quests)),
        () => {},
      );
      if (person) api.profile(person.id).then((p) => setVideos(p.videos), () => {});
    }, [person]),
  );

  if (!clips) return <Loading />;

  const title = (questId: string | null) => quests.find((q) => q.id === questId)?.title;
  const guess = picked ? suggestQuest(picked.recordedAt, videos) : null;
  const send = (questId: string) => {
    if (!picked) return;
    setClip(picked.uri);
    setPicked(null);
    router.push({ pathname: "/send", params: { questId } });
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={s.head}>
        <Pressable onPress={() => router.back()} style={s.back} hitSlop={8} accessibilityRole="button" accessibilityLabel={t.common.close}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <H level="title">{t.saved.title}</H>
      </View>
      <FlatList
        data={clips}
        keyExtractor={(c) => c.uri}
        contentContainerStyle={s.list}
        ListEmptyComponent={<P muted>{t.saved.empty}</P>}
        extraData={[videos, quests]}
        renderItem={({ item }) => {
          const name = title(suggestQuest(item.recordedAt, videos));
          return (
            <Pressable onPress={() => setPicked(item)} style={s.row} accessibilityRole="button">
              <Feather name="film" size={24} color={colors.accent} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[type.label, { color: colors.text }]}>{when(item.recordedAt)}</Text>
                <Text style={[type.caption, { color: colors.muted }]} numberOfLines={1}>
                  {[name, t.saved.size(Math.max(1, Math.round(item.size / 1_000_000)))].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Feather name="chevron-right" size={24} color={colors.muted} />
            </Pressable>
          );
        }}
      />
      <Sheet visible={!!picked} onClose={() => setPicked(null)}>
        <H level="title">{t.saved.pick}</H>
        {title(guess) && <Button label={title(guess)!} icon="send" onPress={() => send(guess!)} />}
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
          {quests
            .filter((q) => q.id !== guess)
            .map((q) => (
              <Button key={q.id} label={q.title} kind="secondary" onPress={() => send(q.id)} />
            ))}
          {quests.length === 0 && <P muted>{t.common.network}</P>}
        </ScrollView>
      </Sheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  back: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, padding: 16, borderRadius: RADIUS.block, backgroundColor: colors.surface, boxShadow: SHADOW },
});
