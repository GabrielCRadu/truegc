import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getClip } from "../clip";
import { Badge, Button, H, Sheet } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { colors, type } from "../theme";
import { sendClip, type UploadHandle } from "../upload";

type Phase = "preview" | "confirm" | "uploading" | "failed" | "sent";

export default function Send() {
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const [uri] = useState(getClip);
  const { person, hasConsent } = usePerson();
  const [phase, setPhase] = useState<Phase>("preview");
  const [progress, setProgress] = useState(0);
  const handle = useRef<UploadHandle | null>(null);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  const [paused, setPaused] = useState(false);

  const togglePlay = () => {
    if (paused) player.play();
    else player.pause();
    setPaused(!paused);
  };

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
      if (handle.current !== h) return; // cancelled while finishing
      setPhase("sent");
    } catch {
      if (handle.current !== h) return; // cancelled
      setPhase("failed");
    }
  };

  const cancel = () => {
    handle.current?.cancel();
    handle.current = null;
    setPhase("preview");
    player.play();
    setPaused(false);
  };

  if (phase === "sent") {
    return (
      <SafeAreaView style={[s.root, { padding: 20 }]}>
        <View style={s.sent}>
          <Badge name="check" color={colors.accent} fg={colors.onAccent} size={96} />
          <H level="hero" style={{ textAlign: "center" }}>{t.send.sent}</H>
        </View>
        <View style={{ gap: 12 }}>
          <Button label={t.send.seeProfile} icon="user" onPress={() => router.replace("/profile")} />
          <Button label={t.send.moreQuests} kind="secondary" icon="target" onPress={() => router.replace("/quests")} />
        </View>
      </SafeAreaView>
    );
  }

  const pct = Math.round(progress * 100);

  return (
    <SafeAreaView style={s.root}>
      <Pressable
        style={s.video}
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={paused ? t.feed.play : t.feed.pause}
      >
        {/* textureView: the Android surface view can stay black inside a modal. */}
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" />
        {paused && (
          <View style={s.paused} pointerEvents="none">
            <Badge name="play" color="rgba(0,0,0,0.6)" fg="#FFFFFF" size={72} />
          </View>
        )}
      </Pressable>
      <View style={s.actions}>
        {phase === "failed" && (
          <View style={s.error} accessibilityLiveRegion="polite">
            <Badge name="alert-circle" color={colors.raised} size={32} />
            <Text style={[type.body, { color: colors.text, flex: 1 }]}>{t.send.failed}</Text>
          </View>
        )}
        <Button label={phase === "failed" ? t.common.retry : t.send.send} icon="send" onPress={() => setPhase("confirm")} />
        <Button label={t.send.retake} kind="secondary" icon="rotate-ccw" onPress={() => router.replace({ pathname: "/camera", params: { questId } })} />
      </View>
      <Sheet visible={phase === "confirm" || phase === "uploading"} onClose={phase === "confirm" ? () => setPhase("preview") : undefined}>
        {phase === "confirm" ? (
          <>
            <H level="title">{t.send.confirmTitle}</H>
            <Button label={t.send.confirmYes} icon="send" onPress={send} />
            <Button label={t.send.confirmNo} kind="secondary" onPress={() => setPhase("preview")} />
          </>
        ) : (
          <>
        <H level="title">{t.send.uploading}</H>
        <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
          <View style={[s.fill, { width: `${pct}%` }]} />
        </View>
        <Text style={[type.display, { color: colors.text }]}>{pct}%</Text>
        {/* Once the file is up it can no longer be taken back. */}
        {progress < 1 && <Button label={t.common.cancel} kind="secondary" onPress={cancel} />}
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  paused: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  video: { flex: 1, margin: 16, marginBottom: 8, borderRadius: 24, overflow: "hidden", backgroundColor: colors.surface },
  actions: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  error: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, borderRadius: 16, padding: 12 },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.raised, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.accent },
  sent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
});
