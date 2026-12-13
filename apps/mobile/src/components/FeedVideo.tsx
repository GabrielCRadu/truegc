import Feather from "@expo/vector-icons/Feather";
import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { fixUrl } from "../api";
import { t } from "../i18n";
import { colors, type } from "../theme";
import type { FeedItem } from "../types";

/** One final video: tap to play / pause. Only the active one plays. */
type Props = { item: FeedItem; width: number; maxHeight: number; active: boolean; onPlay: () => void };

export function FeedVideo({ item, width, maxHeight, active, onPlay }: Props) {
  const player = useVideoPlayer(fixUrl(item.videoUrl), (p) => {
    p.loop = true;
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });

  const { status } = useEvent(player, "statusChange", { status: player.status });

  const pause = useCallback(() => {
    try {
      player.pause();
    } catch {
      // Already released (the item was unmounted).
    }
  }, [player]);

  useEffect(() => {
    if (!active) pause();
  }, [active, pause]);

  // Tabs stay mounted: without this the sound keeps going behind the camera.
  useFocusEffect(useCallback(() => pause, [pause]));

  const toggle = () => {
    if (isPlaying) return pause();
    onPlay();
    // A failed load is retried on the next tap.
    if (status === "error") player.replace(fixUrl(item.videoUrl));
    player.play();
  };

  return (
    <View style={{ gap: 12 }}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`${isPlaying ? t.feed.pause : t.feed.play}: ${item.campaignName}`}
      >
        {/* The native video view must not take the tap or draw over the button. */}
        <View pointerEvents="none">
          <VideoView player={player} style={[s.video, { width, height: Math.min((width * 16) / 9, maxHeight) }]} contentFit="cover" nativeControls={false} surfaceType="textureView" />
        </View>
        {status === "loading" && (
          <View style={s.playWrap} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        )}
        {!isPlaying && status !== "loading" && (
          <View style={s.playWrap} pointerEvents="none">
            <View style={s.play}>
              <Feather name={status === "error" ? "rotate-ccw" : "play"} size={30} color={colors.onAccent} style={{ marginLeft: status === "error" ? 0 : 4 }} />
            </View>
          </View>
        )}
      </Pressable>
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <Text style={[type.headline, { color: colors.text }]}>{item.campaignName}</Text>
        <Text style={[type.caption, { color: colors.muted }]}>{item.creators.map((c) => "@" + handle(c.name)).join("  ")}</Text>
      </View>
    </View>
  );
}

const handle = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

const s = StyleSheet.create({
  video: { borderRadius: 20, backgroundColor: colors.surface, overflow: "hidden" },
  playWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  play: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
});
