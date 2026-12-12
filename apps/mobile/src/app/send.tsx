import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Popup, Title } from "../components/ui";
import { usePerson } from "../person";
import { colors } from "../theme";
import { sendClip, type UploadHandle } from "../upload";
import { t } from "../i18n";
import { useAccent } from "../accent";

type Phase = "preview" | "uploading" | "failed" | "sent";

export default function Send() {
  const A = useAccent();
  const { questId, uri } = useLocalSearchParams<{ questId: string; uri: string }>();
  const { person, hasConsent } = usePerson();
  const [phase, setPhase] = useState<Phase>("preview");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const handle = useRef<UploadHandle | null>(null);
  const player = useVideoPlayer(uri ?? null, (p) => {
    p.loop = true;
    p.play();
  });

  const send = async () => {
    if (!person || !questId || !uri) return;
    if (!hasConsent(person.id)) return router.replace("/welcome");
    player.pause();
    setProgress(0);
    setPhase("uploading");
    const h = sendClip(questId, person.id, uri, setProgress);
    handle.current = h;
    try {
      await h.promise;
      setPhase("sent");
    } catch (e) {
      if (handle.current !== h) return; // cancelled
      setError((e as Error).message);
      setPhase("failed");
    }
  };

  const cancel = () => {
    handle.current?.cancel();
    handle.current = null;
    setPhase("preview");
    player.play();
  };

  if (phase === "sent") {
    return (
      <SafeAreaView style={[s.root, { padding: 20, gap: 16, justifyContent: "flex-end" }]}>
        <View style={{ flex: 1, justifyContent: "flex-end", gap: 8, paddingBottom: 24 }}>
          <Title style={{ fontSize: 72, lineHeight: 76 }}>{t.send.sent}</Title>
          <Body muted>{t.send.checking}</Body>
        </View>
        <View style={{ gap: 12 }}>
          <Button label={t.send.seeProfile} onPress={() => router.replace("/profile")} />
          <Button label={t.send.moreQuests} kind="dark" onPress={() => router.replace("/quests")} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.root}>
      <VideoView player={player} style={s.video} contentFit="cover" nativeControls={false} />
      <View style={s.actions}>
        {phase === "failed" && <Body style={{ color: colors.paper, textAlign: "center" }}>{error}</Body>}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Button
            label={t.send.retake}
            kind="dark"
            style={{ flex: 1 }}
            onPress={() => router.replace({ pathname: "/camera", params: { questId } })}
          />
          <Button label={phase === "failed" ? t.common.retry : t.send.send} style={{ flex: 1 }} onPress={send} />
        </View>
      </View>
      <Popup visible={phase === "uploading"}>
        <Title>{t.send.uploading}</Title>
        <View style={s.bar}>
          <View style={[s.fill, { backgroundColor: A.accent, width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Body muted>{Math.round(progress * 100)}%</Body>
        <Button label={t.common.cancel} kind="dark" onPress={cancel} />
      </Popup>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  video: { flex: 1, margin: 16, borderRadius: 24, overflow: "hidden", backgroundColor: colors.card },
  actions: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: "100%" },
  mark: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.graphite, marginBottom: 12 },
});
