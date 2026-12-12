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
});
export type Quest = z.infer<typeof Quest>;

// ---------- Analysis (one per clip) ----------

export const Quality = z.object({
  blackRatio: z.number(), // 0..1
  blurScore: z.number(),
  loudnessLufs: z.number(),
  durationSec: z.number(),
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
});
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
});
export type TimelineClip = z.infer<typeof TimelineClip>;

export const Caption = z.object({
  text: z.string(),
  startSec: z.number(), // relative to the start of the cut
  endSec: z.number(),
});
export type Caption = z.infer<typeof Caption>;

export const Timeline = z.object({
  questId: z.string(),
  template: z.literal("hook-content-cta"),
  clips: z.array(TimelineClip),
  captions: z.array(Caption),
  brand: Brand,
});
export type Timeline = z.infer<typeof Timeline>;

// ---------- Cuts ----------

export const CutStatus = z.enum(["RENDERING", "READY", "APPROVED", "FAILED"]);
export type CutStatus = z.infer<typeof CutStatus>;

export const Cut = z.object({
  id: z.string(),
  questId: z.string(),
  status: CutStatus,
  timeline: Timeline.nullable(),
  videoUrl: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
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
