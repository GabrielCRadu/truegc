import { useState, type CSSProperties } from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  Series,
  useCurrentFrame,
} from "remotion";
import type { Brand, Caption, Timeline, TimelineClip } from "@truegc/contracts";
import { clipFrames, ctaFrames, FADE_FRAMES, FPS } from "./timing";

const fontStack = (font: string) =>
  `"${font}", "Helvetica Neue", Arial, sans-serif`;

// Fade in at the start and out at the end of a sequence (through black).
function useFade(durationInFrames: number): number {
  const frame = useCurrentFrame();
  const fade = Math.min(FADE_FRAMES, Math.floor(durationInFrames / 2));
  if (fade < 1) return 1;
  return interpolate(
    frame,
    [0, fade, durationInFrames - fade, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
}

function ClipView({ clip, durationInFrames }: { clip: TimelineClip; durationInFrames: number }) {
  const opacity = useFade(durationInFrames);
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <OffthreadVideo
        src={clip.url}
        trimBefore={Math.max(0, Math.round(clip.startSec * FPS))}
        volume={(f) => {
          const fade = Math.min(FADE_FRAMES, Math.floor(durationInFrames / 2));
          if (fade < 1) return 1;
          return interpolate(f, [0, fade, durationInFrames - fade, durationInFrames], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
        }}
        style={{ width: "100%", height: "100%", objectFit: "cover", opacity }}
      />
    </AbsoluteFill>
  );
}

// Logo that never fails the render: on error it simply disappears.
function Logo({ url, style }: { url?: string; style: CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return null;
  return (
    <Img
      src={url}
      maxRetries={1}
      onImageError={() => setFailed(true)}
      style={{ objectFit: "contain", ...style }}
    />
  );
}

function CaptionView({ caption, brand }: { caption: Caption; brand: Brand }) {
  const frame = useCurrentFrame();
  const len = Math.max(1, Math.round((caption.endSec - caption.startSec) * FPS));
  const fade = Math.min(5, Math.floor(len / 2));
  const opacity =
    fade < 1
      ? 1
      : interpolate(frame, [0, fade, len - fade, len], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 380 }}>
      <div
        style={{
          opacity,
          maxWidth: 920,
          padding: "22px 40px",
          borderRadius: 28,
          backgroundColor: "rgba(0, 0, 0, 0.62)",
          borderBottom: `8px solid ${brand.accentColor}`,
          color: "white",
          fontFamily: fontStack(brand.font),
          fontWeight: 800,
          fontSize: 64,
          lineHeight: 1.15,
          textAlign: "center",
          textShadow: "0 3px 10px rgba(0,0,0,0.8)",
        }}
      >
        {caption.text}
      </div>
    </AbsoluteFill>
  );
}

function CtaCard({ brand }: { brand: Brand }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], { extrapolateRight: "clamp" });
  const scale = interpolate(frame, [0, 15], [0.92, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill
      style={{
        opacity,
        backgroundColor: brand.primaryColor,
        justifyContent: "center",
        alignItems: "center",
        fontFamily: fontStack(brand.font),
      }}
    >
      <div style={{ transform: `scale(${scale})`, display: "flex", flexDirection: "column", alignItems: "center", gap: 80 }}>
        <Logo url={brand.logoUrl} style={{ width: 420, height: 420 }} />
        <div
          style={{
            maxWidth: 900,
            padding: "36px 64px",
            borderRadius: 999,
            backgroundColor: brand.accentColor,
            color: brand.primaryColor,
            fontSize: 76,
            fontWeight: 900,
            textAlign: "center",
            lineHeight: 1.1,
          }}
        >
          {brand.ctaText}
        </div>
      </div>
    </AbsoluteFill>
  );
}

export function HookContentCta(props: Timeline) {
  const { clips, captions, brand } = props;
  const clipsTotal = clips.reduce((sum, c) => sum + clipFrames(c), 0);
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Series>
        {clips.map((clip, i) => {
          const d = clipFrames(clip);
          return (
            <Series.Sequence key={`${clip.submissionId}-${i}`} durationInFrames={d}>
              <ClipView clip={clip} durationInFrames={d} />
            </Series.Sequence>
          );
        })}
        <Series.Sequence durationInFrames={ctaFrames()}>
          <CtaCard brand={brand} />
        </Series.Sequence>
      </Series>

      {/* Logo corner overlay, only over the clips (the CTA card has its own). */}
      {clipsTotal > 0 && (
        <Sequence durationInFrames={clipsTotal}>
          <AbsoluteFill style={{ alignItems: "flex-end", padding: 56 }}>
            <Logo
              url={brand.logoUrl}
              style={{
                width: 180,
                height: 180,
                filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.6))",
              }}
            />
          </AbsoluteFill>
        </Sequence>
      )}

      {captions.map((c, i) => {
        const from = Math.max(0, Math.round(c.startSec * FPS));
        const len = Math.round((c.endSec - c.startSec) * FPS);
        if (len < 1) return null;
        return (
          <Sequence key={i} from={from} durationInFrames={len}>
            <CaptionView caption={c} brand={brand} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
