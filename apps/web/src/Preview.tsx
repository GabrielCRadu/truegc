// Plays the chosen clips one after another, like the source viewer of an
// editor: same trims, captions and end card as the render, without rendering.
// Fades and other effects only exist in the final video.

import { useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Same length as CTA_SEC in apps/renderer. */
export const END_CARD_SEC = 3;

export interface PreviewClip {
  id: string;
  startSec: number;
  endSec: number;
  caption: string;
}

export interface PreviewLook {
  font: string;
  primary: string;
  accent: string;
  logoUrl: string | null;
  ctaText: string;
  logoOverlay: boolean;
  captions: boolean;
  endCard: boolean;
  clipAudio: boolean;
  music?: { url: string; volume: number };
}

const length = (c: PreviewClip) => Math.max(0.1, c.endSec - c.startSec);
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** `jump` moves to a part and plays it; a new object means a new jump. */
export function SequencePreview({ clips, look, jump }: { clips: PreviewClip[]; look: PreviewLook; jump?: { part: number } }) {
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const music = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const now = useRef(0);

  const offsets = clips.map((_, i) => clips.slice(0, i).reduce((sum, c) => sum + length(c), 0));
  const clipsTotal = clips.reduce((sum, c) => sum + length(c), 0);
  const total = clipsTotal + (look.endCard ? END_CARD_SEC : 0);
  /** Clip on screen at `t`; clips.length is the end card. */
  const partAt = (t: number) => (look.endCard && t >= clipsTotal ? clips.length : Math.max(0, offsets.filter((o) => o <= t).length - 1));
  const part = partAt(time);
  const key = clips.map((c) => `${c.id}:${c.startSec}:${c.endSec}`).join("|");

  function show(t: number, play: boolean) {
    const at = Math.min(Math.max(0, t), total);
    const i = partAt(at);
    now.current = at;
    setTime(at);
    setPlaying(play);
    videos.current.forEach((v, j) => {
      if (!v) return;
      const clip = clips[j]!;
      if (j !== i) {
        v.pause();
        v.currentTime = clip.startSec; // ready for an instant start
        return;
      }
      v.currentTime = clip.startSec + (at - offsets[j]!);
      if (play) void v.play().catch(() => setPlaying(false));
      else v.pause();
    });
    if (music.current) {
      music.current.currentTime = at;
      if (play) void music.current.play().catch(() => {});
      else music.current.pause();
    }
  }

  useEffect(() => {
    show(Math.min(now.current, total), false);
  }, [key, look.endCard]);

  useEffect(() => {
    if (jump) show(offsets[jump.part] ?? 0, true);
  }, [jump]);

  useEffect(() => {
    if (music.current) music.current.volume = (look.music?.volume ?? 0) * (look.clipAudio ? 0.5 : 1);
  }, [look.music?.url, look.music?.volume, look.clipAudio]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(stamp) {
      const i = partAt(now.current);
      const clip = clips[i];
      const video = videos.current[i];
      if (clip && video) {
        if (video.currentTime >= clip.endSec - 0.03 || video.ended) {
          const next = offsets[i]! + length(clip);
          if (next >= total - 0.01) return show(total, false);
          show(next, true);
        } else {
          now.current = offsets[i]! + Math.max(0, video.currentTime - clip.startSec);
          setTime(now.current);
        }
      } else {
        now.current += (stamp - last) / 1000;
        if (now.current >= total) return show(total, false);
        setTime(now.current);
      }
      last = stamp;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, key, look.endCard]);

  const toggle = () => show(time >= total - 0.05 ? 0 : time, !playing);
  const font = `"${look.font}", sans-serif`;
  const segments = [...clips.map(length), ...(look.endCard ? [END_CARD_SEC] : [])];

  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-[9/16] max-h-[56vh] overflow-hidden rounded-2xl bg-black [container-type:inline-size]">
        {clips.map((c, i) => (
          <video
            key={c.id}
            ref={(el) => {
              videos.current[i] = el;
            }}
            src={api.videoUrl(c.id)}
            preload="auto"
            playsInline
            muted={!look.clipAudio}
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = i === partAt(now.current) ? c.startSec + now.current - offsets[i]! : c.startSec;
            }}
            className={`absolute inset-0 h-full w-full object-cover ${i === part ? "" : "invisible"}`}
          />
        ))}
        {look.captions && clips[part]?.caption && (
          <div className="absolute inset-x-0 bottom-[20%] flex justify-center px-[4%] text-center">
            <span className="rounded-[2.6cqw] bg-black/60 px-[3.7cqw] py-[2cqw] text-[5.9cqw] leading-tight font-extrabold text-white" style={{ fontFamily: font, borderBottom: `0.75cqw solid ${look.accent}` }}>
              {clips[part].caption}
            </span>
          </div>
        )}
        {part === clips.length && look.endCard && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-[8cqw]" style={{ background: look.primary }}>
            {look.logoUrl && <img src={look.logoUrl} alt="" className="w-[38%]" />}
            <span className="rounded-full px-[6cqw] py-[2.6cqw] text-[5.9cqw] font-extrabold" style={{ background: look.accent, color: look.primary, fontFamily: font }}>
              {look.ctaText}
            </span>
          </div>
        )}
        {look.logoOverlay && look.logoUrl && part < clips.length && <img src={look.logoUrl} alt="" className="absolute top-[4%] right-[5%] w-[17%]" />}
        <button className="absolute inset-0" onClick={toggle} aria-label={playing ? "Pause" : "Play"} />
      </div>
      {look.music && <audio ref={music} src={look.music.url} preload="auto" />}
      <div className="flex items-center gap-3">
        <button className="btn-ghost w-20" onClick={toggle}>
          {playing ? "Pause" : "Play"}
        </button>
        <div
          className="flex h-3 flex-1 cursor-pointer gap-0.5"
          role="slider"
          aria-label="Position"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            show(((e.clientX - box.left) / box.width) * total, playing);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") show(time + (e.key === "ArrowLeft" ? -1 : 1), playing);
          }}
        >
          {segments.map((sec, i) => (
            <span key={i} className="bg-card relative overflow-hidden rounded-sm" style={{ flexGrow: sec, flexBasis: 0 }}>
              <span className="bg-ink absolute inset-y-0 left-0" style={{ width: `${Math.min(1, Math.max(0, (time - (offsets[i] ?? clipsTotal)) / sec)) * 100}%` }} />
            </span>
          ))}
        </div>
        <span className="text-muted text-xs font-semibold tabular-nums">
          {clock(time)} / {clock(total)}
        </span>
      </div>
    </div>
  );
}
