import Feather from "@expo/vector-icons/Feather";
import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../api";
import { getClip } from "../clip";
import { Badge, Button, H, Sheet } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { colors, type } from "../theme";
import { sendClip, type UploadHandle } from "../upload";

type Phase = "preview" | "discard" | "confirm" | "uploading" | "failed" | "sent";

export default function Send() {
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const [uri] = useState(getClip);
  const { person, hasConsent } = usePerson();
  const [phase, setPhase] = useState<Phase>("preview");
  const [progress, setProgress] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const handle = useRef<UploadHandle | null>(null);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  const [paused, setPaused] = useState(false);

  // The upload bar glides between the steps the network reports.
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.value = withTiming(progress, { duration: 250 });
  }, [progress, filled]);
  const barStyle = useAnimatedStyle(() => ({ width: `${filled.value * 100}%` }));

  // What "discard" leads to: film again, or leave.
  const retake = useRef(false);
  const askDiscard = (again: boolean) => {
    retake.current = again;
    setPhase("discard");
  };
  const discard = () => {
    if (retake.current) router.replace({ pathname: "/camera", params: { questId } });
    else router.dismissTo("/quests");
  };

  // Android back must not silently throw the clip away.
  useEffect(() => {
    if (phase === "sent") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (phase !== "uploading") askDiscard(false);
      return true;
    });
    return () => sub.remove();
  }, [phase]);

  const togglePlay = () => {
    if (paused) player.play();
    else player.pause();
    setPaused(!paused);
  };

  const send = async () => {
    if (!person || !questId || !uri || handle.current) return;
    if (!hasConsent(person.id)) return router.replace("/welcome");
    player.pause();
    setPaused(true);
    setProgress(0);
    setPhase("uploading");
    const h = sendClip(questId, person.id, uri, setProgress);
    handle.current = h;
    try {
      await h.promise;
      if (handle.current !== h) return; // cancelled while finishing
      setPhase("sent");
    } catch (err) {
      if (handle.current !== h) return; // cancelled
      handle.current = null;
      // The API says why there is no place; anything else is a network problem.
      const why = err instanceof ApiError && err.status === 409 ? err.message : "";
      setRefused(why.includes("full") ? t.send.full : why.includes("closed") ? t.send.closed : why.includes("already") ? t.send.already : null);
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
          <Animated.View entering={ZoomIn.springify().damping(14)}>
            <Badge name="check" color={colors.accent} fg={colors.onAccent} size={96} />
          </Animated.View>
          <H level="hero" style={{ textAlign: "center" }}>{t.send.sent}</H>
        </View>
        <View style={{ gap: 12 }}>
          <Button label={t.send.seeProfile} icon="user" onPress={() => router.dismissTo("/profile")} />
          <Button label={t.send.moreQuests} kind="secondary" icon="target" onPress={() => router.dismissTo("/quests")} />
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
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
        {paused && (
          <View style={s.paused} pointerEvents="none">
            <Badge name="play" color="rgba(0,0,0,0.6)" fg="#FFFFFF" size={72} />
          </View>
        )}
      </Pressable>
      <Pressable style={s.close} onPress={() => askDiscard(false)} hitSlop={6} accessibilityRole="button" accessibilityLabel={t.common.close}>
        <Feather name="x" size={22} color="#FFFFFF" />
      </Pressable>
      <View style={s.actions}>
        {phase === "failed" && (
          <View style={s.error} accessibilityLiveRegion="polite">
            <Badge name="alert-circle" color={colors.raised} size={32} />
            <Text style={[type.body, { color: colors.text, flex: 1 }]}>{refused ?? t.send.failed}</Text>
          </View>
        )}
        <Button label={phase === "failed" ? t.common.retry : t.send.send} icon="send" onPress={() => setPhase("confirm")} />
        <Button label={t.send.retake} kind="secondary" icon="rotate-ccw" onPress={() => askDiscard(true)} />
      </View>
      <Sheet
        visible={phase === "discard" || phase === "confirm" || phase === "uploading"}
        onClose={phase === "uploading" ? undefined : () => setPhase("preview")}
      >
        {phase === "discard" ? (
          <>
            <H level="title">{t.send.discardTitle}</H>
            <Button label={t.send.discard} icon="trash-2" onPress={discard} />
            <Button label={t.send.keep} kind="secondary" onPress={() => setPhase("preview")} />
          </>
        ) : phase === "confirm" ? (
          <>
            <H level="title">{t.send.confirmTitle}</H>
            <Button label={t.send.confirmYes} icon="send" onPress={send} />
            <Button label={t.send.confirmNo} kind="secondary" onPress={() => setPhase("preview")} />
          </>
        ) : (
          <>
        <H level="title">{t.send.uploading}</H>
        <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
          <Animated.View style={[s.fill, barStyle]} />
        </View>
        <Text style={[type.hero, { color: colors.text, textAlign: "center" }]}>{pct}%</Text>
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
  close: { position: "absolute", top: 56, left: 28, width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  paused: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  video: { flex: 1, margin: 16, marginBottom: 8, borderRadius: 20, overflow: "hidden", backgroundColor: "#000" },
  actions: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  error: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, borderRadius: 16, padding: 12 },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.raised, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.accent },
  sent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
});
