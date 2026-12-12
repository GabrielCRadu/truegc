import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fixUrl } from "../api";
import { colors, fonts, type } from "../theme";
import { t } from "../i18n";
import type { FeedItem } from "../types";

/** One approved video: tap to play / pause. */
export function FeedVideo({ item, width }: { item: FeedItem; width: number }) {
  const player = useVideoPlayer(fixUrl(item.videoUrl), (p) => {
    p.loop = true;
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });

  return (
    <View style={{ gap: 10 }}>
      <Pressable
        onPress={() => (isPlaying ? player.pause() : player.play())}
        accessibilityRole="button"
        accessibilityLabel={`${isPlaying ? t.profile.pause : t.profile.play}: ${item.campaignName}`}
      >
        <VideoView
          player={player}
          style={[s.video, { width, height: (width * 16) / 9 }]}
          contentFit="cover"
          nativeControls={false}
        />
        {!isPlaying && (
          <View style={s.playWrap} pointerEvents="none">
            <View style={s.play} />
          </View>
        )}
      </Pressable>
      <Text style={s.campaign}>{item.campaignName}</Text>
      <Text style={s.creators}>{item.creators.map((c) => "@" + handle(c.name)).join("  ")}</Text>
    </View>
  );
}

const handle = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

const s = StyleSheet.create({
  video: { borderRadius: 20, backgroundColor: colors.card, overflow: "hidden" },
  playWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  // Flat triangle play mark
  play: {
    width: 0,
    height: 0,
    borderTopWidth: 22,
    borderBottomWidth: 22,
    borderLeftWidth: 36,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: colors.paper,
    marginLeft: 8,
  },
  campaign: { ...type.headline, color: colors.text },
  creators: { ...type.caption, color: colors.grey },
});
