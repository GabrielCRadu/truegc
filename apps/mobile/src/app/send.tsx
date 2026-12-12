import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Popup, Title } from "../components/ui";
import { usePerson } from "../person";
import { colors } from "../theme";
import { sendClip, type UploadHandle } from "../upload";

type Phase = "preview" | "uploading" | "failed" | "sent";

export default function Send() {
  const { questId, uri } = useLocalSearchParams<{ questId: string; uri: string }>();
  const { person } = usePerson();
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
      <SafeAreaView style={[s.root, s.center]}>
        <View style={s.mark} />
        <Title>Sent</Title>
        <Body muted style={{ textAlign: "center" }}>We are checking your clip</Body>
        <View style={{ alignSelf: "stretch", gap: 12, marginTop: 24 }}>
          <Button label="See profile" onPress={() => router.replace("/profile")} />
          <Button label="More quests" kind="dark" onPress={() => router.replace("/quests")} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.root}>
      <VideoView player={player} style={s.video} contentFit="cover" nativeControls={false} />
      <View style={s.actions}>
        {phase === "failed" && <Body style={{ color: colors.red, textAlign: "center" }}>{error}</Body>}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Button
            label="Retake"
            kind="dark"
            style={{ flex: 1 }}
            onPress={() => router.replace({ pathname: "/camera", params: { questId } })}
          />
          <Button label={phase === "failed" ? "Retry" : "Send"} style={{ flex: 1 }} onPress={send} />
        </View>
      </View>
      <Popup visible={phase === "uploading"}>
        <Title style={{ fontSize: 26 }}>Uploading</Title>
        <View style={s.bar}>
          <View style={[s.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Body muted>{Math.round(progress * 100)}%</Body>
        <Button label="Cancel" kind="dark" onPress={cancel} />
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
  fill: { height: "100%", backgroundColor: colors.orange },
  mark: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.blue, marginBottom: 12 },
});
