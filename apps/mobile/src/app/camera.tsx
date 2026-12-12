import Feather from "@expo/vector-icons/Feather";
import * as Brightness from "expo-brightness";
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getQuest } from "../api";
import { setClip } from "../clip";
import { Badge, Button, H, P, STEP_ICON, type IconName } from "../components/ui";
import { questSteps, t } from "../i18n";
import { colors, TOUCH, type } from "../theme";
import type { Quest } from "../types";

// On the live camera image everything is white on dark glass.
const W = "#FFFFFF";

const MAX_SEC = 30;
const MIN_SEC = 3;

export default function Camera() {
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const cam = useRef<CameraView>(null);
  const discard = useRef(false);
  const [camPerm, askCam] = useCameraPermissions();
  const [micPerm, askMic] = useMicrophonePermissions();
  const [quest, setQuest] = useState<Quest | null>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (questId) getQuest(questId).then(setQuest, () => setQuest(null));
  }, [questId]);

  // Elapsed time while recording; recordAsync itself stops at maxDuration.
  useEffect(() => {
    if (!recording) return;
    setElapsed(0);
    const started = Date.now();
    const id = setInterval(() => setElapsed(Math.min(MAX_SEC, (Date.now() - started) / 1000)), 100);
    return () => clearInterval(id);
  }, [recording]);

  // Front camera has no torch: light the face with the screen instead.
  const screenFlash = torch && facing === "front";
  useEffect(() => {
    if (!screenFlash) return;
    let previous: number | null = null;
    let off = false;
    (async () => {
      previous = await Brightness.getBrightnessAsync();
      if (!off) await Brightness.setBrightnessAsync(1);
    })().catch(() => {});
    return () => {
      off = true;
      const restore =
        Platform.OS === "android"
          ? Brightness.restoreSystemBrightnessAsync()
          : previous === null
            ? Promise.resolve()
            : Brightness.setBrightnessAsync(previous);
      restore.catch(() => {});
    };
  }, [screenFlash]);

  if (!camPerm || !micPerm) return <View style={s.root} />;
  if (!camPerm.granted || !micPerm.granted) {
    const blocked = (!camPerm.granted && !camPerm.canAskAgain) || (!micPerm.granted && !micPerm.canAskAgain);
    return (
      <SafeAreaView style={[s.root, s.center, { backgroundColor: colors.bg }]}>
        <Badge name="camera" color={colors.accent} fg={colors.onAccent} size={72} />
        <H level="title" style={{ textAlign: "center" }}>{t.camera.permissionTitle}</H>
        <Button
          label={t.camera.allow}
          style={{ alignSelf: "stretch" }}
          onPress={async () => {
            if (blocked) return Linking.openSettings();
            if (!camPerm.granted) await askCam();
            if (!micPerm.granted) await askMic();
          }}
        />
        <Button label={t.common.close} kind="secondary" style={{ alignSelf: "stretch" }} onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const record = async () => {
    if (!cam.current || recording) return;
    discard.current = false;
    setRecording(true);
    try {
      const res = await cam.current.recordAsync({ maxDuration: MAX_SEC });
      if (discard.current) return;
      if (res?.uri) {
        setClip(res.uri);
        router.replace({ pathname: "/send", params: { questId } });
      }
    } catch {
      // Recording failed or was interrupted; stay on the camera.
    } finally {
      setRecording(false);
    }
  };

  const close = () => {
    if (recording) {
      discard.current = true;
      cam.current?.stopRecording();
    }
    router.back();
  };

  const canStop = elapsed >= MIN_SEC;
  const secs = Math.floor(elapsed);
  const left = MAX_SEC - secs;
  const steps = quest ? questSteps(quest) : [];

  return (
    <View style={s.root}>
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        mode="video"
        facing={facing}
        enableTorch={torch && facing === "back"}
        // Best-effort: the device may pick a lower quality or ignore the bitrate.
        videoQuality="1080p"
        videoBitrate={8_000_000}
        onCameraReady={() => setReady(true)}
      />
      <StatusBar style={screenFlash ? "dark" : "light"} />
      {screenFlash && <View pointerEvents="none" style={s.flash} />}
      <SafeAreaView style={s.overlay} pointerEvents="box-none">
        <View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${(elapsed / MAX_SEC) * 100}%` }]} />
          </View>
          <View style={s.top}>
            <IconButton name="x" label={t.camera.close} onPress={close} />
            <View
              style={[s.timer, recording && { backgroundColor: W }]}
              accessibilityLiveRegion="polite"
              accessibilityLabel={recording ? `${left} s` : t.quests.duration}
            >
              {recording && <View style={s.recDot} />}
              <Text style={[type.label, { color: recording ? "#000" : W }]}>
                {recording ? `0:${String(left).padStart(2, "0")}` : "0:30"}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <IconButton name={torch ? "zap" : "zap-off"} label={torch ? t.camera.torchOff : t.camera.torchOn} onPress={() => setTorch((v) => !v)} />
              <IconButton name="refresh-cw" label={t.camera.flip} disabled={recording} onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} />
            </View>
          </View>
        </View>

        <View style={{ gap: 18, paddingHorizontal: 16, paddingBottom: 20 }}>
          {quest && !recording && (
            <View style={s.panel}>
              <Text style={[type.headline, { color: W }]} numberOfLines={1}>{quest.title}</Text>
              {steps.length > 0 ? (
                steps.map((st) => (
                  <View key={st.kind} style={s.step}>
                    <Feather name={STEP_ICON[st.kind]} size={16} color={st.kind === "avoid" ? "#C8C8CC" : W} style={{ marginTop: 2 }} />
                    <Text style={s.stepText} numberOfLines={2}>
                      <Text style={{ fontFamily: "InstrumentSans_600SemiBold" }}>{st.label}{st.kind === "vibe" ? ":" : ""} </Text>
                      {st.text}
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={s.stepText} numberOfLines={3}>{quest.description}</Text>
              )}
            </View>
          )}
          <View style={{ alignItems: "center", gap: 8 }}>
            <Pressable
              disabled={!ready || (recording && !canStop)}
              onPress={() => (recording ? cam.current?.stopRecording() : record())}
              accessibilityRole="button"
              accessibilityLabel={recording ? t.camera.stop : t.camera.record}
              style={[s.recOuter, !ready && { opacity: 0.4 }]}
            >
              <View style={recording ? s.recStop : s.recInner} />
            </Pressable>
            {recording && !canStop && <Text style={[type.caption, s.minimum]}>{t.camera.minimum}</Text>}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function IconButton({ name, label, onPress, disabled }: { name: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[s.icon, disabled && { opacity: 0.4 }]}
    >
      <Feather name={name} size={22} color={W} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  // Warm white frame plus a wash, so the preview stays visible through it.
  flash: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(255,244,230,0.45)", borderWidth: 36, borderColor: "#FFF4E6" },
  minimum: { color: W, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 10, overflow: "hidden", paddingHorizontal: 10, paddingVertical: 4 },
  center: { alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  overlay: { flex: 1, justifyContent: "space-between" },
  track: { height: 4, marginHorizontal: 16, marginTop: 8, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" },
  fill: { height: "100%", backgroundColor: W },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  timer: { flexDirection: "row", alignItems: "center", gap: 8, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.6)" },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#000" },
  icon: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  panel: { backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 18, padding: 14, gap: 8 },
  step: { flexDirection: "row", gap: 10 },
  stepText: { ...type.body, fontSize: 15, lineHeight: 21, color: W, flex: 1 },
  recOuter: { width: 84, height: 84, borderRadius: 42, borderWidth: 5, borderColor: W, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  recInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: W },
  recStop: { width: 30, height: 30, borderRadius: 6, backgroundColor: W },
});
