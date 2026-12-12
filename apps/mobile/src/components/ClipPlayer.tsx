// Plays one of the attendee's own clips inside a sheet. Tap to pause.
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { clipUrl } from "../api";
import { t } from "../i18n";
import { colors } from "../theme";

export function ClipPlayer({ submissionId }: { submissionId: string }) {
  const player = useVideoPlayer(clipUrl(submissionId), (p) => {
    p.loop = true;
    p.play();
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { status } = useEvent(player, "statusChange", { status: player.status });

  return (
    <Pressable
      style={s.box}
      onPress={() => (isPlaying ? player.pause() : player.play())}
      accessibilityRole="button"
      accessibilityLabel={isPlaying ? t.feed.pause : t.feed.play}
    >
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
      {status === "loading" && (
        <View style={s.center} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" size="large" />
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { height: 380, borderRadius: 20, overflow: "hidden", backgroundColor: colors.text },
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
});
