import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  AbsoluteFill,
  Audio,
  Freeze,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  useCurrentFrame,
  useDelayRender,
} from "remotion";
import type { Brand, Caption, ClipLook, Enter, Layer, TextLayer, Timeline, TransitionKind } from "@truegc/contracts";
import {
  captionSlots,
  FADE_FRAMES,
  fadeInputRange,
  eased,
  fadeOutInputRange,
  FPS,
  HEIGHT,
  mixPose,
  poseAt,
  REST_POSE,
  WIDTH,
  type Pose,
  layout,
  musicGain,
  SOUND_MAX_FRAMES,
  SOUND_VOLUME,
  timelineOptions,
  transitionKind,
  transitionLength,
  transitionProgress,
  type ClipSlot,
} from "./timing";

// Font stack: brand.font first (either installed on the render machine or
// loaded from brand.fontUrl, see useBrandFont), then fonts that ship with
// Windows or almost everywhere.
const fontName = (font: string) => font.replace(/["\\]/g, "").trim();
const fontStack = (font: string) => {
  const name = fontName(font);
  return `${name ? `"${name}", ` : ""}"Segoe UI", Arial, Helvetica, sans-serif`;
};

const FONT_TIMEOUT_MS = 15_000;
const continuedHandles = new Set<number>();

// Loads brand.fontUrl with the FontFace API under the family brand.font and
// holds the frame until it is ready. A font that fails or takes longer than
// FONT_TIMEOUT_MS is skipped: the text falls back to the font stack.
function useBrandFont(font: string, url?: string): void {
  const { delayRender, continueRender } = useDelayRender();
  const family = fontName(font);
  const [handle] = useState(() =>
    url && family ? delayRender(`font ${family}`, { timeoutInMilliseconds: FONT_TIMEOUT_MS + 10_000 }) : null,
  );
  useEffect(() => {
    if (handle === null || !url) return;
    const finish = () => {
      if (continuedHandles.has(handle)) return;
      continuedHandles.add(handle);
      continueRender(handle);
    };
    const timer = setTimeout(() => {
      console.warn(`brand font timed out, using the fallback stack: ${url}`);
      finish();
    }, FONT_TIMEOUT_MS);
    new FontFace(family, `url("${url.replace(/"/g, "%22")}")`, { weight: "100 900" })
      .load()
      .then((face) => {
        document.fonts.add(face);
        finish();
      })
      .catch((err) => {
        console.warn(`brand font failed to load, using the fallback stack: ${err}`);
        finish();
      })
      .finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
    // continueRender is left out on purpose: the font loads once per handle.
  }, [handle, url, family]);
}

// 0..1 fade in at the start and out at the end of `len` frames. Short
// sequences get a shorter fade or none (see fadeInputRange).
function fadeAt(frame: number, len: number, max: number = FADE_FRAMES): number {
  const range = fadeInputRange(len, max);
  if (!range) return 1;
  return interpolate(frame, range, [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

// 1..0 fade out over the last `max` frames of `len`.
function fadeOutAt(frame: number, len: number, max: number = FADE_FRAMES): number {
  const range = fadeOutInputRange(len, max);
  if (!range) return 1;
  return interpolate(frame, range, [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

const ZOOM_FROM = 1.3;

// Transform of the incoming part at progress p (0 = start, 1 = settled).
function incomingStyle(kind: TransitionKind, p: number): CSSProperties {
  if (kind === "slide") return { transform: `translateX(${((1 - p) * 100).toFixed(3)}%)` };
  if (kind === "zoom") return { transform: `scale(${(ZOOM_FROM - (ZOOM_FROM - 1) * p).toFixed(4)})`, opacity: p };
  return {};
}

// Transform of the outgoing part (its frozen last frame) at progress p.
function outgoingStyle(kind: TransitionKind, p: number): CSSProperties {
  if (kind === "slide") return { transform: `translateX(${(-p * 100).toFixed(3)}%)` };
  if (kind === "zoom") return { transform: `scale(${(1 + (ZOOM_FROM - 1) * p).toFixed(4)})` };
  return {};
}

const videoStyle: CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
const trimOf = (slot: ClipSlot) => Math.max(0, Math.round(slot.clip.startSec * FPS));

// ---------- Creative edit ----------

const poseStyle = (p: Pose): CSSProperties => ({
  transform: `translate(${(p.x * WIDTH) / 100}px, ${(p.y * HEIGHT) / 100}px) scale(${p.scale}) rotate(${p.rotate}deg)`,
  opacity: p.opacity,
  ...(p.blur > 0 ? { filter: `blur(${p.blur}px)` } : {}),
});

const gradeFilter = (look?: ClipLook) => {
  const c = look?.color;
  return c
    ? `brightness(${c.brightness ?? 1}) contrast(${c.contrast ?? 1}) saturate(${c.saturate ?? 1}) hue-rotate(${c.hueRotate ?? 0}deg) grayscale(${c.grayscale ?? 0})`
    : undefined;
};

const wipeClip = (wipe: Enter["wipe"], p: number): string | undefined => {
  const rest = `${((1 - p) * 100).toFixed(2)}%`;
  if (wipe === "left") return `inset(0 0 0 ${rest})`;
  if (wipe === "right") return `inset(0 ${rest} 0 0)`;
  if (wipe === "up") return `inset(${rest} 0 0 0)`;
  if (wipe === "down") return `inset(0 0 ${rest} 0)`;
  if (wipe === "circle") return `circle(${(p * 75).toFixed(2)}% at 50% 50%)`;
  return undefined;
};

// A clip with its own keyframed camera, color grade and way in.
function LookView({ slot, prev, clipAudio }: { slot: ClipSlot; prev?: ClipSlot; clipAudio: boolean }) {
  const frame = useCurrentFrame();
  const look = slot.clip.look!;
  const enter = look.enter;
  const frames = enter ? Math.max(1, Math.min(slot.len, Math.round(enter.durationSec * FPS))) : 0;
  const entering = !!enter && frame < frames;
  const p = entering ? eased((frame + 1) / frames, enter.ease) : 1;
  const prevPose = prev ? poseAt(prev.clip.look?.motion, (prev.len - 1) / FPS) : REST_POSE;
  return (
    <AbsoluteFill style={{ backgroundColor: "black", overflow: "hidden" }}>
      {entering && prev && (
        <AbsoluteFill style={{ filter: gradeFilter(prev.clip.look) }}>
          <AbsoluteFill style={poseStyle(prevPose)}>
            <Freeze frame={prev.len - 1}>
              <OffthreadVideo src={prev.clip.url} trimBefore={trimOf(prev)} muted style={videoStyle} />
            </Freeze>
          </AbsoluteFill>
        </AbsoluteFill>
      )}
      <AbsoluteFill style={entering ? { clipPath: wipeClip(enter.wipe, p) } : undefined}>
        <AbsoluteFill style={entering ? poseStyle(mixPose(enter, REST_POSE, p)) : undefined}>
          <AbsoluteFill style={{ filter: gradeFilter(look) }}>
            <AbsoluteFill style={poseStyle(poseAt(look.motion, frame / FPS))}>
              <OffthreadVideo
                src={slot.clip.url}
                trimBefore={trimOf(slot)}
                muted={!clipAudio}
                volume={(f) => fadeAt(f, slot.len, 2)}
                style={videoStyle}
              />
            </AbsoluteFill>
          </AbsoluteFill>
        </AbsoluteFill>
      </AbsoluteFill>
      {enter?.flash && entering && (
        <AbsoluteFill style={{ backgroundColor: enter.flash, opacity: 1 - (frame + 1) / frames }} />
      )}
    </AbsoluteFill>
  );
}

function TextContent({ layer }: { layer: TextLayer }) {
  const sec = useCurrentFrame() / FPS;
  const s = layer.stagger;
  if (!s) return <>{layer.text}</>;
  const parts = s.unit === "word" ? layer.text.split(/(\s+)/) : [...layer.text];
  let n = 0;
  return (
    <>
      {parts.map((part, i) => {
        if (!part.trim()) return <span key={i}>{part}</span>;
        const t = (sec - n++ * s.delaySec) / s.from.durationSec;
        const pose = t >= 1 ? REST_POSE : mixPose(s.from, REST_POSE, eased(t, s.from.ease));
        return (
          <span key={i} style={{ display: "inline-block", ...poseStyle(pose), ...(t < 0 ? { opacity: 0 } : {}) }}>
            {part}
          </span>
        );
      })}
    </>
  );
}

function LayerView({ layer }: { layer: Layer }) {
  const moved = poseStyle(poseAt(layer.motion, useCurrentFrame() / FPS));
  const box: CSSProperties = {
    position: "absolute",
    left: `${layer.x}%`,
    top: `${layer.y}%`,
    ...moved,
    // Centred on x/y first, then moved.
    transform: `translate(-50%, -50%) ${moved.transform}`,
  };
  return (
    <AbsoluteFill style={{ mixBlendMode: layer.blend ?? "normal", overflow: "hidden" }}>
      {layer.type === "image" ? (
        <Img
          src={layer.src}
          maxRetries={1}
          style={{
            ...box,
            width: (layer.width * WIDTH) / 100,
            ...(layer.height ? { height: (layer.height * HEIGHT) / 100, objectFit: "contain" } : {}),
            maxWidth: "none",
          }}
        />
      ) : layer.type === "shape" ? (
        <div
          style={{
            ...box,
            width: (layer.width * WIDTH) / 100,
            height: (layer.height * HEIGHT) / 100,
            borderRadius: layer.shape === "ellipse" ? "50%" : 0,
            ...(layer.border ? { border: `${layer.border}px solid ${layer.color}` } : { backgroundColor: layer.color }),
          }}
        />
      ) : (
        <div
          style={{
            ...box,
            width: "max-content",
            maxWidth: WIDTH - 80,
            textAlign: "center",
            whiteSpace: "pre-wrap",
            color: layer.color,
            fontFamily: fontStack(layer.font),
            fontSize: layer.size,
            fontWeight: layer.weight ?? 800,
            lineHeight: 1.05,
            letterSpacing: layer.letterSpacing ?? 0,
            textTransform: layer.uppercase ? "uppercase" : "none",
            ...(layer.background ? { backgroundColor: layer.background, padding: "0.2em 0.4em" } : {}),
            ...(layer.outline
              ? { WebkitTextStroke: `${Math.max(2, layer.size / 30)}px ${layer.outline}`, paintOrder: "stroke" }
              : {}),
          }}
        >
          <TextContent layer={layer} />
        </div>
      )}
    </AbsoluteFill>
  );
}

function EditFont({ family, url }: { family: string; url: string }) {
  useBrandFont(family, url);
  return null;
}

// Last frame of the previous part, held still under a slide or zoom.
function Outgoing({ prev, kind, p }: { prev: ClipSlot; kind: TransitionKind; p: number }) {
  return (
    <AbsoluteFill style={{ backgroundColor: "black", ...outgoingStyle(kind, p) }}>
      <Freeze frame={prev.len - 1}>
        <OffthreadVideo src={prev.clip.url} trimBefore={trimOf(prev)} muted style={videoStyle} />
      </Freeze>
    </AbsoluteFill>
  );
}

// Wraps the incoming part of a slide or zoom: the previous clip's last
// frame underneath, the part moving in on top.
function TransitionIn({
  prev,
  kind,
  len,
  children,
  style,
}: {
  prev?: ClipSlot;
  kind: TransitionKind;
  len: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  const t = prev && (kind === "slide" || kind === "zoom") ? transitionLength(len) : 0;
  const p = transitionProgress(frame, t);
  const moving = t > 0 && p < 1;
  return (
    <AbsoluteFill>
      {moving && prev && <Outgoing prev={prev} kind={kind} p={p} />}
      <AbsoluteFill style={{ ...style, ...(moving ? incomingStyle(kind, p) : {}) }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
}

function ClipView({
  slot,
  prev,
  kind,
  fadeOutAtEnd,
  holdAtEnd,
  clipAudio,
}: {
  slot: ClipSlot;
  prev?: ClipSlot;
  kind: TransitionKind;
  fadeOutAtEnd: boolean; // last clip with no end card after it
  clipAudio: boolean;
  holdAtEnd: boolean; // the next part brings its own way in
}) {
  const frame = useCurrentFrame();
  const len = slot.len;
  if (kind === "fade") {
    // Fade in and out through black (the original behaviour).
    return (
      <AbsoluteFill style={{ backgroundColor: "black" }}>
        <OffthreadVideo
          src={slot.clip.url}
          trimBefore={trimOf(slot)}
          muted={!clipAudio}
          volume={(f) => fadeAt(f, len)}
          style={{ ...videoStyle, opacity: holdAtEnd && frame > len / 2 ? 1 : fadeAt(frame, len) }}
        />
      </AbsoluteFill>
    );
  }
  const outFade = (f: number) => (fadeOutAtEnd ? fadeOutAt(f, len) : 1);
  return (
    <TransitionIn prev={prev} kind={kind} len={len} style={{ backgroundColor: "black" }}>
      <OffthreadVideo
        src={slot.clip.url}
        trimBefore={trimOf(slot)}
        muted={!clipAudio}
        // A 2-frame ramp at both ends avoids clicks at hard audio cuts.
        volume={(f) => fadeAt(f, len, 2) * outFade(f)}
        style={{ ...videoStyle, opacity: outFade(frame) }}
      />
    </TransitionIn>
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

function CaptionView({ caption, brand, len }: { caption: Caption; brand: Brand; len: number }) {
  const opacity = fadeAt(useCurrentFrame(), len, 5);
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

function CtaContent({ brand, animate }: { brand: Brand; animate: boolean }) {
  const frame = useCurrentFrame();
  const scale = animate ? interpolate(frame, [0, 15], [0.92, 1], { extrapolateRight: "clamp" }) : 1;
  return (
    <AbsoluteFill
      style={{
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

function CtaCard({ brand, kind, prev, len }: { brand: Brand; kind: TransitionKind; prev?: ClipSlot; len: number }) {
  const frame = useCurrentFrame();
  if (kind === "fade") {
    // Fades in from black (the last clip faded out), as before.
    const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], { extrapolateRight: "clamp" });
    return (
      <AbsoluteFill style={{ opacity }}>
        <CtaContent brand={brand} animate />
      </AbsoluteFill>
    );
  }
  return (
    <TransitionIn prev={prev} kind={kind} len={len}>
      <CtaContent brand={brand} animate={kind !== "cut"} />
    </TransitionIn>
  );
}

export function HookContentCta(props: Timeline) {
  const { captions, brand, music } = props;
  const options = timelineOptions(props);
  const kind = transitionKind(props);
  const soundUrl = props.transition?.soundUrl;
  const lay = layout(props);
  const { clips, clipsTotal, total } = lay;
  useBrandFont(brand.font, brand.fontUrl);
  const musicVolume = Math.max(0, Math.min(1, music?.volume ?? 0));

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {clips.map((slot, i) => (
        <Sequence key={`${slot.clip.submissionId}-${i}`} from={slot.from} durationInFrames={slot.len}>
          {slot.clip.look ? (
            <LookView slot={slot} prev={clips[i - 1]} clipAudio={options.clipAudio} />
          ) : (
            <ClipView
              slot={slot}
              prev={clips[i - 1]}
              kind={kind}
              fadeOutAtEnd={i === clips.length - 1 && lay.ctaLen === 0}
              holdAtEnd={!!clips[i + 1]?.clip.look?.enter}
              clipAudio={options.clipAudio}
            />
          )}
        </Sequence>
      ))}
      {lay.ctaLen > 0 && (
        <Sequence from={lay.ctaFrom} durationInFrames={lay.ctaLen}>
          {props.edit?.endCardBackground ? (
            <AbsoluteFill style={{ backgroundColor: props.edit.endCardBackground }} />
          ) : (
            <CtaCard brand={brand} kind={kind} prev={clips[clips.length - 1]} len={lay.ctaLen} />
          )}
        </Sequence>
      )}

      {/* Logo corner overlay, only over the clips (the CTA card has its own). */}
      {options.logoOverlay && clipsTotal > 0 && (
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

      {/* The editor's layers, in the order given (later ones on top). */}
      {props.edit?.fonts.map((f) => <EditFont key={f.url} family={f.family} url={f.url} />)}
      {props.edit?.layers.map((layer) => {
        const from = Math.min(total - 1, Math.round(layer.startSec * FPS));
        const len = Math.min(total - from, Math.round((layer.endSec - layer.startSec) * FPS));
        return len > 0 ? (
          <Sequence key={layer.id} from={from} durationInFrames={len}>
            <LayerView layer={layer} />
          </Sequence>
        ) : null;
      })}

      {/* Captions only over the clips, one at a time (see captionSlots). */}
      {options.captions && !props.edit?.hideCaptions &&
        captionSlots(captions, clipsTotal).map(({ index, from, len }) => (
          <Sequence key={index} from={from} durationInFrames={len}>
            <CaptionView caption={captions[index]!} brand={brand} len={len} />
          </Sequence>
        ))}

      {/* Song under the whole video, cut at the end with a fade out. */}
      {music && musicVolume > 0 && (
        <Sequence durationInFrames={total}>
          <Audio
            src={music.url}
            volume={(f) => musicVolume * musicGain(f, total, clipsTotal, options.clipAudio)}
          />
        </Sequence>
      )}

      {/* Transition sound at each clip boundary and into the end card. */}
      {soundUrl &&
        lay.boundaries.map((b) => (
          <Sequence key={`sound-${b}`} from={b} durationInFrames={Math.max(1, Math.min(SOUND_MAX_FRAMES, total - b))}>
            <Audio src={soundUrl} volume={SOUND_VOLUME} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
}
