import { z } from "zod";

// Shared types for API, AI pipeline, renderer, MCP, web and mobile.
// Additive changes only (see CLAUDE.md).

// ---------- Users ----------

export const UserRole = z.enum(["organiser", "attendee"]);
export type UserRole = z.infer<typeof UserRole>;

export const User = z.object({
  id: z.string(),
  role: UserRole,
  name: z.string(),
});
export type User = z.infer<typeof User>;

// ---------- Quests ----------

export const CriterionType = z.enum(["phrase", "visual", "action", "brand"]);
export type CriterionType = z.infer<typeof CriterionType>;

export const Criterion = z.object({
  id: z.string(),
  type: CriterionType,
  description: z.string(), // plain language, shown to attendee and organiser
});
export type Criterion = z.infer<typeof Criterion>;

export const Brand = z.object({
  logoUrl: z.url().optional(),
  primaryColor: z.string(), // hex, e.g. "#111111"
  accentColor: z.string(),
  font: z.string(),
  /** Uploaded font file (ttf/otf/woff2); without it the font must be installed. */
  fontUrl: z.url().optional(),
  ctaText: z.string(),
});
export type Brand = z.infer<typeof Brand>;

export const Quest = z.object({
  id: z.string(),
  organiserId: z.string(),
  title: z.string(),
  description: z.string(), // organiser free text
  criteria: z.array(Criterion),
  brand: Brand.nullable(),
  createdAt: z.string(), // ISO
  // Campaign quests (all optional so quest-only flows keep working)
  campaignId: z.string().nullable().optional(),
  role: z.lazy(() => QuestRole).nullable().optional(), // multi-cut part; null for single
  position: z.number().optional(), // order among content quests
  status: z.lazy(() => QuestStatus).optional(),
  visible: z.string().nullable().optional(), // must be visible
  said: z.string().nullable().optional(), // must be said
  vibe: z.string().nullable().optional(),
  avoid: z.string().nullable().optional(),
  referenceVideoUrl: z.string().nullable().optional(),
});
export type Quest = z.infer<typeof Quest>;

export const QuestRole = z.enum(["hook", "content", "cta"]);
export type QuestRole = z.infer<typeof QuestRole>;

export const QuestStatus = z.enum(["DRAFT", "PUBLISHED"]);
export type QuestStatus = z.infer<typeof QuestStatus>;

// ---------- Analysis (one per clip) ----------

export const Quality = z.object({
  blackRatio: z.number(), // 0..1
  blurScore: z.number(),
  loudnessLufs: z.number(),
  durationSec: z.number(),
  shakeScore: z.number().optional(), // camera jitter, 0 = still
  ok: z.boolean(),
  reason: z.string().optional(),
});
export type Quality = z.infer<typeof Quality>;

export const Safety = z.object({
  rejected: z.boolean(),
  brandSafe: z.boolean(),
  reason: z.string().optional(),
});
export type Safety = z.infer<typeof Safety>;

export const CriterionResult = z.object({
  id: z.string(), // Criterion.id
  passed: z.boolean(),
  confidence: z.number(), // 0..1
  evidenceSec: z.number().nullable(), // null when not passed
  reason: z.string(),
});
export type CriterionResult = z.infer<typeof CriterionResult>;

export const Roles = z.object({
  hook: z.number(), // 0..1
  content: z.number(),
  cta: z.number(),
});
export type Roles = z.infer<typeof Roles>;

export const Segment = z.object({
  startSec: z.number(),
  endSec: z.number(),
});
export type Segment = z.infer<typeof Segment>;

export const Analysis = z.object({
  submissionId: z.string(),
  quality: Quality,
  safety: Safety,
  criteria: z.array(CriterionResult),
  roles: Roles,
  bestSegment: Segment,
  summary: z.string(),
  score: z.number(), // 0..100
  topic: z.number().optional(), // 0..3, how much the clip is about the quest
  transcript: z.string().optional(), // what was said, when the quest asks for words
});

/** Clips scored below this never go into a cut. Passing clips score at least this. */
export const MIN_CUT_SCORE = 50;
export type Analysis = z.infer<typeof Analysis>;

// ---------- Submissions ----------

export const SubmissionStatus = z.enum([
  "UPLOADED",
  "PROCESSING",
  "SCORED",
  "REJECTED",
]);
export type SubmissionStatus = z.infer<typeof SubmissionStatus>;

export const Submission = z.object({
  id: z.string(),
  questId: z.string(),
  attendeeId: z.string(),
  status: SubmissionStatus,
  storagePath: z.string(),
  score: z.number().nullable(),
  brandSafe: z.boolean().nullable(), // set when SCORED
  rejectReason: z.string().nullable(), // set when REJECTED
  analysis: Analysis.nullable(),
  createdAt: z.string(),
});
export type Submission = z.infer<typeof Submission>;

// ---------- Timeline (renderer input) ----------

export const ClipRole = z.enum(["hook", "content", "cta"]);
export type ClipRole = z.infer<typeof ClipRole>;

export const TimelineClip = z.object({
  submissionId: z.string(),
  url: z.string(),
  startSec: z.number(),
  endSec: z.number(),
  role: ClipRole,
  questId: z.string().optional(), // campaign cuts: the part quest this clip fills
});
export type TimelineClip = z.infer<typeof TimelineClip>;

export const Caption = z.object({
  text: z.string(),
  startSec: z.number(), // relative to the start of the cut
  endSec: z.number(),
});
export type Caption = z.infer<typeof Caption>;

export const TransitionKind = z.enum(["cut", "fade", "slide", "zoom"]);
export type TransitionKind = z.infer<typeof TransitionKind>;

export const TimelineOptions = z.object({
  logoOverlay: z.boolean(),
  captions: z.boolean(),
  endCard: z.boolean(),
  clipAudio: z.boolean(),
});
export type TimelineOptions = z.infer<typeof TimelineOptions>;

export const Timeline = z.object({
  questId: z.string(), // campaign cuts: the first part quest
  campaignId: z.string().optional(),
  // single: one clip with overlays, no hook/content/cta structure
  template: z.enum(["hook-content-cta", "single"]),
  clips: z.array(TimelineClip),
  captions: z.array(Caption),
  brand: Brand,
  // Defaults when missing: everything on, fade, no music
  options: TimelineOptions.optional(),
  music: z.object({ url: z.string(), volume: z.number() }).optional(), // volume 0..1
  transition: z.object({ kind: TransitionKind, soundUrl: z.string().optional() }).optional(),
});
export type Timeline = z.infer<typeof Timeline>;

// ---------- Cuts ----------

// DRAFT: campaign cut timeline built, organiser can swap clips, not rendered
export const CutStatus = z.enum(["DRAFT", "RENDERING", "READY", "APPROVED", "FAILED"]);
export type CutStatus = z.infer<typeof CutStatus>;

export const Cut = z.object({
  id: z.string(),
  questId: z.string(),
  status: CutStatus,
  timeline: Timeline.nullable(),
  videoUrl: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
  campaignId: z.string().nullable().optional(),
});
export type Cut = z.infer<typeof Cut>;

// ---------- API request / response bodies ----------

export const CreateQuestInput = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  brand: Brand.optional(),
});
export type CreateQuestInput = z.infer<typeof CreateQuestInput>;

export const CreateSubmissionInput = z.object({
  questId: z.string(),
  attendeeId: z.string(),
  contentType: z.string().default("video/mp4"),
});
export type CreateSubmissionInput = z.infer<typeof CreateSubmissionInput>;

export const CreateSubmissionResponse = z.object({
  submission: Submission,
  uploadUrl: z.string(), // client PUTs the file here
});
export type CreateSubmissionResponse = z.infer<typeof CreateSubmissionResponse>;

export const ApiError = z.object({
  error: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

// Request body types as clients send them (defaults still optional).
export type CreateQuestBody = z.input<typeof CreateQuestInput>;
export type CreateSubmissionBody = z.input<typeof CreateSubmissionInput>;

// ---------- Campaigns (design decisions 2026-12-12) ----------

export const CampaignType = z.enum(["single", "multi"]);
export type CampaignType = z.infer<typeof CampaignType>;

export const CampaignStage = z.enum(["DRAFT", "FILMING", "READY"]);
export type CampaignStage = z.infer<typeof CampaignStage>;

/** Final video settings, owned by the campaign. Asset ids point at BrandAsset. */
export const VideoSettings = z.object({
  songAssetId: z.string().nullable(),
  music: z.boolean(),
  musicVolume: z.number().min(0).max(1),
  logoOverlay: z.boolean(),
  captions: z.boolean(),
  endCard: z.boolean(),
  clipAudio: z.boolean(),
  ctaText: z.string(),
  primaryColor: z.string(),
  accentColor: z.string(),
  transition: TransitionKind,
  transitionSoundAssetId: z.string().nullable(),
});
export type VideoSettings = z.infer<typeof VideoSettings>;

export const Campaign = z.object({
  id: z.string(),
  organiserId: z.string(),
  name: z.string(),
  type: CampaignType,
  coverUrl: z.string().nullable(),
  stage: CampaignStage,
  settings: VideoSettings,
  quests: z.array(Quest), // hook, content (by position), cta
  createdAt: z.string(),
});
export type Campaign = z.infer<typeof Campaign>;

export const BrandAssetKind = z.enum(["logo", "font", "song", "sound", "cover", "reference"]);
export type BrandAssetKind = z.infer<typeof BrandAssetKind>;

export const BrandAsset = z.object({
  id: z.string(),
  kind: BrandAssetKind,
  name: z.string(),
  url: z.string(),
  createdAt: z.string(),
});
export type BrandAsset = z.infer<typeof BrandAsset>;

/** Organiser-level brand sheet (Brand Assets screen). */
export const BrandKit = z.object({
  organiserId: z.string(),
  logoUrl: z.string().nullable(),
  primaryColor: z.string(),
  accentColor: z.string(),
  palette: z.array(z.string()),
  font: z.string(),
  fontUrl: z.string().nullable(),
  assets: z.array(BrandAsset),
});
export type BrandKit = z.infer<typeof BrandKit>;

export const FeedItem = z.object({
  cutId: z.string(),
  campaignId: z.string(),
  campaignName: z.string(),
  videoUrl: z.string(),
  creators: z.array(z.object({ id: z.string(), name: z.string() })),
  approvedAt: z.string(),
});
export type FeedItem = z.infer<typeof FeedItem>;

export const ProfileVideoState = z.enum(["CHECKING", "SCORED", "IN_FEED", "REJECTED"]);
export type ProfileVideoState = z.infer<typeof ProfileVideoState>;

export const Profile = z.object({
  user: User,
  questCount: z.number(),
  videos: z.array(
    z.object({
      submission: Submission,
      questTitle: z.string(),
      campaignName: z.string().nullable(),
      state: ProfileVideoState,
    }),
  ),
});
export type Profile = z.infer<typeof Profile>;

// Request bodies
export const CreateCampaignInput = z.object({
  name: z.string().min(1),
  type: CampaignType,
  coverUrl: z.string().nullable().optional(),
});
export type CreateCampaignBody = z.input<typeof CreateCampaignInput>;

export const UpdateCampaignInput = z.object({
  name: z.string().min(1).optional(),
  coverUrl: z.string().nullable().optional(),
  settings: VideoSettings.partial().optional(),
});
export type UpdateCampaignBody = z.input<typeof UpdateCampaignInput>;

export const QuestFieldsInput = z.object({
  title: z.string().min(1),
  role: QuestRole.nullable().optional(),
  position: z.number().optional(),
  visible: z.string().nullable().optional(),
  said: z.string().nullable().optional(),
  vibe: z.string().nullable().optional(),
  avoid: z.string().nullable().optional(),
  referenceVideoUrl: z.string().nullable().optional(),
});
export type QuestFieldsBody = z.input<typeof QuestFieldsInput>;

export const UpdateBrandKitInput = BrandKit.omit({ organiserId: true, assets: true }).partial();
export type UpdateBrandKitBody = z.input<typeof UpdateBrandKitInput>;

export const UploadUrlInput = z.object({
  kind: BrandAssetKind,
  fileName: z.string().min(1),
  contentType: z.string().min(1),
});
export type UploadUrlBody = z.input<typeof UploadUrlInput>;

export const UploadUrlResponse = z.object({ uploadUrl: z.string(), url: z.string() });
export type UploadUrlResponse = z.infer<typeof UploadUrlResponse>;

export const AddBrandAssetInput = BrandAsset.pick({ kind: true, name: true, url: true });
export type AddBrandAssetBody = z.input<typeof AddBrandAssetInput>;

export const SwapPartInput = z.object({
  submissionId: z.string(),
  startSec: z.number().optional(),
  endSec: z.number().optional(),
});
export type SwapPartBody = z.input<typeof SwapPartInput>;

// Image-use terms shown by the attendee app (GET /terms?lang=ro)
export const Terms = z.object({
  version: z.string(),
  lang: z.string(),
  title: z.string(),
  agree: z.string(), // checkbox label
  points: z.array(z.string()),
});
export type Terms = z.infer<typeof Terms>;
