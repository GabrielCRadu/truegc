import Feather from "@expo/vector-icons/Feather";
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getQuest } from "../api";
import { Body, Button, Chip } from "../components/ui";
import { colors, fonts, TOUCH } from "../theme";
import type { Quest } from "../types";
import { t } from "../i18n";
import { useAccent } from "../accent";

const MAX_SEC = 30;

export default function Camera() {
  const A = useAccent();
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const cam = useRef<CameraView>(null);
  const [camPerm, askCam] = useCameraPermissions();
  const [micPerm, askMic] = useMicrophonePermissions();
  const [quest, setQuest] = useState<Quest | null>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [left, setLeft] = useState(MAX_SEC);

  useEffect(() => {
    if (questId) getQuest(questId).then(setQuest, () => setQuest(null));
  }, [questId]);

  // Countdown while recording; recordAsync itself stops at maxDuration.
  useEffect(() => {
    if (!recording) return;
    setLeft(MAX_SEC);
    const started = Date.now();
    const t = setInterval(() => {
      setLeft(Math.max(0, MAX_SEC - Math.floor((Date.now() - started) / 1000)));
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  if (!camPerm || !micPerm) return <View style={s.root} />;
  if (!camPerm.granted || !micPerm.granted) {
    return (
      <SafeAreaView style={[s.root, s.center]}>
        <Body style={{ textAlign: "center" }}>{t.camera.permission}</Body>
        <Button
          label={t.camera.allow}
          onPress={async () => {
            if (!camPerm.granted) await askCam();
            if (!micPerm.granted) await askMic();
          }}
        />
        <Button label={t.common.close} kind="dark" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const record = async () => {
    if (!cam.current || recording) return;
    setRecording(true);
    try {
      const res = await cam.current.recordAsync({ maxDuration: MAX_SEC });
      if (res?.uri) router.replace({ pathname: "/send", params: { questId, uri: res.uri } });
    } catch {
      // Recording failed or was interrupted; stay on the camera.
    } finally {
      setRecording(false);
    }
  };

  const reminders = [quest?.visible, quest?.said ? `${t.camera.say}: ${quest.said}` : null, quest?.vibe].filter(
    (r): r is string => !!r,
  );
  const mm = `0:${String(left).padStart(2, "0")}`;

  return (
    <View style={s.root}>
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        mode="video"
        facing={facing}
        enableTorch={torch}
        // Best-effort: the device may pick a lower quality or ignore the bitrate.
        videoQuality="1080p"
        videoBitrate={8_000_000}
        onCameraReady={() => setReady(true)}
      />
      <SafeAreaView style={s.overlay} pointerEvents="box-none">
        <View style={s.top}>
          <IconButton name="x" label={t.camera.close} onPress={() => (recording ? cam.current?.stopRecording() : router.back())} />
          <Text style={[s.timer, recording && { color: colors.paper }]}>{mm}</Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <IconButton name={torch ? "zap" : "zap-off"} label={torch ? t.camera.torchOff : t.camera.torchOn} onPress={() => setTorch((t) => !t)} />
            <IconButton
              name="refresh-cw"
              label={t.camera.flip}
              disabled={recording}
              onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))}
            />
          </View>
        </View>

        <View style={{ gap: 20 }}>
          {reminders.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {reminders.map((r) => (
                <Chip key={r} label={r} color="rgba(9,9,11,0.75)" />
              ))}
            </ScrollView>
          )}
          <View style={s.bottom}>
            <Pressable
              disabled={!ready}
              onPress={() => (recording ? cam.current?.stopRecording() : record())}
              accessibilityRole="button"
              accessibilityLabel={recording ? t.camera.stop : t.camera.record}
              style={[s.recOuter, !ready && { opacity: 0.4 }]}
            >
              <View style={[recording ? s.recStop : s.recDot, { backgroundColor: A.accent }]} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function IconButton({ name, label, onPress, disabled }: { name: keyof typeof Feather.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} style={[s.icon, disabled && { opacity: 0.4 }]}>
      <Feather name={name} size={22} color={colors.text} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  center: { alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  overlay: { flex: 1, justifyContent: "space-between" },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  timer: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.text },
  icon: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: "rgba(9,9,11,0.6)", alignItems: "center", justifyContent: "center" },
  chips: { gap: 8, paddingHorizontal: 16 },
  bottom: { alignItems: "center", paddingBottom: 24 },
  recOuter: { width: 84, height: 84, borderRadius: 42, borderWidth: 5, borderColor: colors.text, alignItems: "center", justifyContent: "center" },
  recDot: { width: 62, height: 62, borderRadius: 31 },
  recStop: { width: 30, height: 30, borderRadius: 6 },
});
