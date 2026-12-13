// Pure campaign logic: quest order, default settings, criteria from the
// structured quest fields, publish checks and the campaign timeline.
// No I/O here, so it is easy to test.

import { MIN_CUT_SCORE } from "@truegc/contracts";
import type {
  Brand,
  BrandAsset,
  BrandKit,
  Campaign,
  Caption,
  Criterion,
  Quest,
  Submission,
  Timeline,
  TimelineClip,
  VideoSettings,
} from "@truegc/contracts";

const ROLE_ORDER = { hook: 0, content: 1, cta: 2 } as const;

/** hook, content (by position), cta, then quests without a role. */
export function sortCampaignQuests(qs: Quest[]): Quest[] {
  const rank = (q: Quest) => (q.role ? ROLE_ORDER[q.role] : 3);
  return [...qs].sort(
    (a, b) => rank(a) - rank(b) || (a.position ?? 0) - (b.position ?? 0) || a.createdAt.localeCompare(b.createdAt),
  );
}

export function defaultSettings(kit: Pick<BrandKit, "primaryColor" | "accentColor"> | null): VideoSettings {
  return {
    songAssetId: null,
    music: true,
    musicVolume: 0.35,
    logoOverlay: true,
    captions: true,
    endCard: true,
    clipAudio: true,
    ctaText: "Join the quest",
    primaryColor: kit?.primaryColor ?? "#1F3AFF",
    accentColor: kit?.accentColor ?? "#FF7A1A",
    transition: "fade",
    transitionSoundAssetId: null,
  };
}

export interface QuestFieldValues {
  title: string;
  visible?: string | null;
  said?: string | null;
  vibe?: string | null;
  avoid?: string | null;
}

const clean = (s: string | null | undefined) => (s ?? "").trim();

/** Criteria straight from the fields: no AI call, no quota. */
export function criteriaFromFields(f: QuestFieldValues): Criterion[] {
  const out: Criterion[] = [];
  if (clean(f.visible)) out.push({ id: `c${out.length + 1}`, type: "visual", description: `Shows ${clean(f.visible)}` });
  if (clean(f.said)) out.push({ id: `c${out.length + 1}`, type: "phrase", description: `Says "${clean(f.said)}" out loud` });
  if (out.length === 0) out.push({ id: "c1", type: "visual", description: `Shows ${clean(f.title)}` });
  return out;
}

/**
 * Plain description shown to attendees (phone) and given to the analysis.
 * Avoid stays in: the analysis treats it as something that must not appear.
 */
export function questDescription(f: QuestFieldValues): string {
  const sentence = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).replace(/[.!?]+$/, "") + ".";
  const parts = [
    clean(f.visible) && sentence(`filmează ${clean(f.visible)}`),
    clean(f.said) && `Spune „${clean(f.said)}”.`,
    clean(f.avoid) && sentence(`evită ${clean(f.avoid)}`),
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : clean(f.title);
}

/** The quests that become parts of the final video, in order. */
export function partQuests(c: Campaign): Quest[] {
  const published = c.quests.filter((q) => q.status !== "DRAFT");
  if (c.type === "single") return published.slice(0, 1);
  return sortCampaignQuests(published.filter((q) => q.role));
}

/** Reason the campaign cannot be published, or null. */
export function publishProblem(c: Campaign): string | null {
  if (c.quests.length === 0) return "add a quest first";
  if (c.type === "single") {
    return c.quests.length === 1 ? null : "a single video campaign has exactly one quest";
  }
  const has = (r: string) => c.quests.some((q) => q.role === r);
  // cta is optional: two sidequests (hook + content) make a video too.
  const missing = ["hook", "content"].filter((r) => !has(r));
  return missing.length ? `missing ${missing.join(", ")} quest` : null;
}

/** Best eligible clip of a quest (list sorted by score). No eligible clip: none, never a bad one. */
export function bestClip(subs: Submission[]): Submission | null {
  return subs.find((s) => s.status === "SCORED" && s.brandSafe !== false && s.analysis && (s.score ?? 0) >= MIN_CUT_SCORE) ?? null;
}

export interface TimelinePart {
  quest: Quest;
  submission: Submission;
  url: string;
  startSec: number;
  endSec: number;
  caption?: string;
}

export interface TimelineInput {
  campaign: Campaign;
  kit: BrandKit | null;
  assets: Map<string, BrandAsset>;
  parts: TimelinePart[];
}

export function campaignBrand(c: Campaign, kit: BrandKit | null): Brand {
  const s = c.settings;
  return {
    ...(kit?.logoUrl ? { logoUrl: kit.logoUrl } : {}),
    primaryColor: s.primaryColor,
    accentColor: s.accentColor,
    font: kit?.font ?? "Bricolage Grotesque",
    ...(kit?.fontUrl ? { fontUrl: kit.fontUrl } : {}),
    ctaText: s.ctaText,
  };
}

export function buildCampaignTimeline({ campaign, kit, assets, parts }: TimelineInput): Timeline {
  const s = campaign.settings;
  const single = campaign.type === "single";
  const clips: TimelineClip[] = parts.map((p) => ({
    submissionId: p.submission.id,
    url: p.url,
    startSec: p.startSec,
    endSec: p.endSec,
    role: single ? "content" : (p.quest.role ?? "content"),
    questId: p.quest.id,
    ...(p.caption !== undefined ? { caption: p.caption } : {}),
  }));

  // One caption per clip: the organiser's title, else what the part asks to say, else the quest title.
  const captions: Caption[] = [];
  let t = 0;
  for (const p of parts) {
    const len = Math.max(0, p.endSec - p.startSec);
    const text = p.caption !== undefined ? p.caption.trim() : clean(p.quest.said) || p.quest.title;
    if (len > 0.4 && text) captions.push({ text, startSec: t, endSec: t + len });
    t += len;
  }

  const song = s.music && s.songAssetId ? assets.get(s.songAssetId) : undefined;
  const sound = s.transitionSoundAssetId ? assets.get(s.transitionSoundAssetId) : undefined;

  return {
    questId: parts[0]?.quest.id ?? campaign.quests[0]?.id ?? campaign.id,
    campaignId: campaign.id,
    template: single ? "single" : "hook-content-cta",
    clips,
    captions,
    brand: campaignBrand(campaign, kit),
    options: {
      logoOverlay: s.logoOverlay,
      captions: s.captions,
      endCard: s.endCard,
      clipAudio: s.clipAudio,
    },
    ...(song ? { music: { url: song.url, volume: s.musicVolume } } : {}),
    transition: { kind: s.transition, ...(sound ? { soundUrl: sound.url } : {}) },
  };
}

/** Segment for a clip: requested values, else the analysis best segment. */
export function segmentFor(sub: Submission, startSec?: number, endSec?: number): { startSec: number; endSec: number } {
  const best = sub.analysis?.bestSegment ?? { startSec: 0, endSec: 5 };
  const duration = sub.analysis?.quality.durationSec;
  let start = startSec ?? best.startSec;
  let end = endSec ?? best.endSec;
  if (duration && duration > 0) {
    start = Math.min(Math.max(0, start), duration);
    end = Math.min(Math.max(0, end), duration);
  }
  if (end - start < 0.5) {
    start = best.startSec;
    end = best.endSec;
  }
  return { startSec: start, endSec: end };
}

/**
 * A rebuilt timeline keeps what the Editor agent added: each clip's look (by
 * submission) and, unless a clip changed, the layers placed over the video.
 */
export function carryEdit(prev: Timeline, next: Timeline): Timeline {
  const looks = new Map(prev.clips.map((c) => [c.submissionId, c.look]));
  const same =
    prev.clips.length === next.clips.length &&
    prev.clips.every((c, i) => c.submissionId === next.clips[i]!.submissionId);
  return {
    ...next,
    clips: next.clips.map((c) => (looks.get(c.submissionId) ? { ...c, look: looks.get(c.submissionId) } : c)),
    ...(prev.edit && same ? { edit: prev.edit } : {}),
    ...(prev.thumbnail ? { thumbnail: prev.thumbnail } : {}),
  };
}
