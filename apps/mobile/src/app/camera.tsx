import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Brightness from "expo-brightness";
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { Accelerometer } from "expo-sensors";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Linking, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getQuest } from "../api";
import { setClip } from "../clip";
import { Badge, Button, H, type IconName } from "../components/ui";
import { questPrompt, t } from "../i18n";
import { colors, TOUCH, type } from "../theme";
import type { Quest } from "../types";

// On the live camera image everything is white on dark glass.
const W = "#FFFFFF";

const MAX_SEC = 30;
const MIN_SEC = 3;

/**
 * Which side the phone is turned to: -1 or 1 when held sideways, 0 upright.
 * The app is locked to portrait, so only gravity can tell.
 */
function useSideways() {
  const [side, setSide] = useState<-1 | 0 | 1>(0);
  useEffect(() => {
    Accelerometer.setUpdateInterval(200);
    const sub = Accelerometer.addListener(({ x, y }) => {
      setSide((now) => {
        if (Math.abs(x) > 0.7 && Math.abs(y) < 0.5) return x > 0 ? 1 : -1;
        if (Math.abs(y) > 0.7 && Math.abs(x) < 0.5) return 0;
        // Flat or in between: keep the last answer, no flicker.
        return now;
      });
    });
    return () => sub.remove();
  }, []);
  return side;
}

export default function Camera() {
  const { questId } = useLocalSearchParams<{ questId: string }>();
  const cam = useRef<CameraView>(null);
  const discard = useRef(false);
  const [camPerm, askCam, getCam] = useCameraPermissions();
  const [micPerm, askMic, getMic] = useMicrophonePermissions();
  const [quest, setQuest] = useState<Quest | null>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(0); // 0..1, set by pinching
  const side = useSideways();

  const zoomNow = useRef(0);
  zoomNow.current = zoom;
  const pinch = useRef({ from: 0, distance: 0 });
  const pinchZoom = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          pinch.current.distance = 0;
        },
        onPanResponderMove: (e) => {
          const [a, b] = e.nativeEvent.touches;
          if (!a || !b) {
            pinch.current.distance = 0;
            return;
          }
          const d = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          if (!pinch.current.distance) pinch.current = { from: zoomNow.current, distance: d };
          else setZoom(Math.min(1, Math.max(0, pinch.current.from + (d - pinch.current.distance) / 700)));
        },
      }),
    [],
  );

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

  // Android back and app switching also end the recording; the camera then
  // still hands back a file, which must not open the send screen.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      // Back from Settings: pick up a permission granted there.
      if (state === "active") {
        getCam();
        getMic();
      }
      if (state !== "background") return;
      discard.current = true;
      cam.current?.stopRecording();
    });
    return () => {
      sub.remove();
      discard.current = true;
    };
  }, []);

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
        <View style={s.ask}>
          <Badge name="camera" color={colors.accent} fg={colors.onAccent} size={96} />
          <H level="title" style={{ textAlign: "center" }}>{t.camera.permissionTitle}</H>
        </View>
        <Button
          label={blocked ? t.camera.openSettings : t.camera.allow}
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
    setFailed(false);
    setRecording(true);
    try {
      const res = await cam.current.recordAsync({ maxDuration: MAX_SEC });
      if (discard.current) return;
      if (res?.uri) {
        setClip(res.uri);
        router.replace({ pathname: "/send", params: { questId } });
      }
    } catch {
      // Stay on the camera and say so.
      if (!discard.current) setFailed(true);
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

  return (
    <View style={s.root}>
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        mode="video"
        facing={facing}
        enableTorch={torch && facing === "back"}
        zoom={zoom}
        onMountError={() => setFailed(true)}
        // Best-effort: the device may pick a lower quality or ignore the bitrate.
        videoQuality="1080p"
        videoBitrate={8_000_000}
        onCameraReady={() => setReady(true)}
      />
      <View style={StyleSheet.absoluteFill} {...pinchZoom.panHandlers} />
      <StatusBar style={screenFlash ? "dark" : "light"} />
      {screenFlash && <View pointerEvents="none" style={s.flash} />}
      {/* Clips are cut into a vertical video. Turned so it reads while sideways. */}
      {side !== 0 && (
        <View style={s.turnWrap} pointerEvents="none">
          {/* Android and iOS report gravity on x with opposite signs. */}
          <View style={[s.turn, { transform: [{ rotate: side > 0 === (Platform.OS === "android") ? "90deg" : "-90deg" }] }]} accessibilityLiveRegion="assertive">
            <MaterialCommunityIcons name="phone-rotate-portrait" size={40} color="#000" />
            <Text style={[type.headline, { color: "#000" }]}>{t.camera.upright}</Text>
          </View>
        </View>
      )}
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
              <IconButton name="zap" active={torch} label={torch ? t.camera.torchOff : t.camera.torchOn} onPress={() => setTorch((v) => !v)} />
              <IconButton name="flip" label={t.camera.flip} disabled={recording} onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} />
            </View>
          </View>
        </View>

        <View style={{ gap: 18, paddingHorizontal: 16, paddingBottom: 20 }}>
          {failed && <Text style={[type.caption, s.minimum, { alignSelf: "center" }]}>{t.camera.failed}</Text>}
          {quest && (
            <View style={s.panel}>
              {!recording && <Text style={[type.headline, { color: W }]} numberOfLines={1}>{quest.title}</Text>}
              <Text style={s.stepText} numberOfLines={recording ? 2 : 4}>{questPrompt(quest)}</Text>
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
              {recording && !canStop ? (
                <Text style={[type.title, { color: W }]}>{MIN_SEC - secs}</Text>
              ) : (
                <View style={recording ? s.recStop : s.recInner} />
              )}
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function IconButton({ name, label, onPress, disabled, active }: { name: IconName | "flip"; label: string; onPress: () => void; disabled?: boolean; active?: boolean }) {
  const color = active ? "#000" : W;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[s.icon, active && { backgroundColor: W }, disabled && { opacity: 0.4 }]}
    >
      {name === "flip" ? (
        <MaterialCommunityIcons name="camera-flip-outline" size={24} color={color} />
      ) : (
        <Feather name={name} size={22} color={color} />
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  ask: { flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center", gap: 18 },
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
  turnWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", zIndex: 1 },
  turn: { alignItems: "center", gap: 10, paddingVertical: 18, paddingHorizontal: 22, borderRadius: 20, backgroundColor: W },
  icon: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  panel: { backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 18, padding: 14, gap: 8 },
  stepText: { ...type.body, fontSize: 15, lineHeight: 21, color: W },
  recOuter: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: W, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  recInner: { width: 64, height: 64, borderRadius: 32, backgroundColor: W },
  recStop: { width: 30, height: 30, borderRadius: 6, backgroundColor: W },
});
