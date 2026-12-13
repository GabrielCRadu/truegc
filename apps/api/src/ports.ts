import type { AgentInput, AgentResult, AgentTools, Still } from "@truegc/ai";
// Small interfaces the routes and the job runner depend on.
// Production: Supabase. Tests and running without keys: in-memory / local.

import type {
  Analysis,
  Brand,
  BrandAsset,
  BrandAssetKind,
  BrandKit,
  Campaign,
  CampaignStage,
  CampaignType,
  QuestRole,
  QuestStatus,
  VideoSettings,
  Criterion,
  Cut,
  CutStatus,
  Quest,
  Submission,
  SubmissionStatus,
  Terms,
  Timeline,
  User,
  UserRole,
} from "@truegc/contracts";

export const DEFAULT_ORGANISER_ID = "00000000-0000-0000-0000-000000000001";

export const DEFAULT_BRAND: Brand = {
  primaryColor: "#111111",
  accentColor: "#ff3366",
  font: "Inter",
  ctaText: "Join the quest",
};

export interface QuestFields {
  campaignId?: string | null;
  role?: QuestRole | null;
  position?: number;
  status?: QuestStatus;
  visible?: string | null;
  said?: string | null;
  vibe?: string | null;
  avoid?: string | null;
  referenceVideoUrl?: string | null;
  durationMin?: number | null;
  closesAt?: string | null;
  spots?: number | null;
}

export interface NewQuest extends QuestFields {
  organiserId: string;
  title: string;
  description: string;
  criteria: Criterion[];
}

export interface QuestPatch extends QuestFields {
  title?: string;
  description?: string;
  criteria?: Criterion[];
}

export interface NewCampaign {
  organiserId: string;
  name: string;
  type: CampaignType;
  coverUrl: string | null;
  settings: VideoSettings;
}

export interface CampaignPatch {
  name?: string;
  coverUrl?: string | null;
  settings?: VideoSettings;
  stage?: CampaignStage;
}

export interface CampaignQuery {
  organiserId?: string;
  stage?: CampaignStage;
  /** Only PUBLISHED quests in the result (phone). */
  publishedOnly?: boolean;
}

export type BrandKitPatch = Partial<Omit<BrandKit, "organiserId" | "assets">>;

export interface NewCut {
  questId: string;
  campaignId?: string | null;
  status?: CutStatus;
  timeline?: Timeline | null;
}

export interface NewSubmission {
  id: string;
  questId: string;
  attendeeId: string;
  storagePath: string;
}

export interface SubmissionPatch {
  status?: SubmissionStatus;
  score?: number | null;
  brandSafe?: boolean | null;
  rejectReason?: string | null;
  analysis?: Analysis | null;
  fileDeleted?: boolean;
}

export interface CutPatch {
  approvedAt?: string | null;
  status?: CutStatus;
  timeline?: Timeline | null;
  videoUrl?: string | null;
  error?: string | null;
}

export interface Store {
  kind: "supabase" | "memory";
  listUsers(role?: UserRole): Promise<User[]>;
  getUser(id: string): Promise<User | null>;
  /** The attendee with this email, created with the given name on first sign-in. */
  signIn(email: string, name: string, termsVersion: string): Promise<User>;
  acceptTerms(userId: string, termsVersion: string): Promise<void>;

  listQuests(): Promise<Quest[]>;
  getQuest(id: string): Promise<Quest | null>;
  createQuest(q: NewQuest): Promise<Quest>;
  setBrand(questId: string, brand: Brand): Promise<void>;
  updateQuest(id: string, patch: QuestPatch): Promise<Quest>;
  deleteQuest(id: string): Promise<void>;

  createCampaign(c: NewCampaign): Promise<Campaign>;
  getCampaign(id: string, opts?: { publishedOnly?: boolean }): Promise<Campaign | null>;
  /** Newest first. */
  listCampaigns(q?: CampaignQuery): Promise<Campaign[]>;
  updateCampaign(id: string, patch: CampaignPatch): Promise<Campaign>;

  /** Latest published image-use terms in that language. */
  getTerms(lang: string): Promise<Terms | null>;

  /** null when the organiser never saved one. */
  getBrandKit(organiserId: string): Promise<BrandKit | null>;
  saveBrandKit(organiserId: string, patch: BrandKitPatch): Promise<BrandKit>;
  addBrandAsset(organiserId: string, a: { kind: BrandAssetKind; name: string; url: string }): Promise<BrandAsset>;
  getBrandAsset(id: string): Promise<BrandAsset | null>;
  deleteBrandAsset(organiserId: string, id: string): Promise<void>;

  createSubmission(s: NewSubmission): Promise<Submission>;
  getSubmission(id: string): Promise<Submission | null>;
  /** Best score first, unscored last. */
  listQuestSubmissions(questId: string): Promise<Submission[]>;
  /** Newest first. */
  listAttendeeSubmissions(attendeeId: string): Promise<Submission[]>;
  listSubmissionsByStatus(status: SubmissionStatus): Promise<Submission[]>;
  updateSubmission(id: string, patch: SubmissionPatch): Promise<Submission>;

  createCut(questId: string | NewCut): Promise<Cut>;
  listCampaignCuts(campaignId: string): Promise<Cut[]>;
  /** APPROVED campaign cuts, newest approval first. */
  listApprovedCuts(): Promise<(Cut & { approvedAt: string })[]>;
  getCut(id: string): Promise<Cut | null>;
  listCuts(questId: string): Promise<Cut[]>;
  listCutsByStatus(status: CutStatus): Promise<Cut[]>;
  updateCut(id: string, patch: CutPatch): Promise<Cut>;
}

export interface Files {
  /** Url the client PUTs the raw file to. */
  createUploadUrl(storagePath: string, contentType: string): Promise<string>;
  /** Delete an uploaded clip; missing files are not an error. */
  removeUpload(storagePath: string): Promise<void>;
  /** True when the client finished uploading the file. */
  exists(storagePath: string): Promise<boolean>;
  /** Copy an uploaded clip to a local path (for ffmpeg / Gemini). */
  downloadUpload(storagePath: string, destPath: string, signal?: AbortSignal): Promise<void>;
  /** Playable url for an uploaded clip (signed if the bucket is private). */
  playbackUrl(storagePath: string, expiresInSec: number): Promise<string>;
  /** Upload a rendered mp4, return its public url. */
  uploadRender(localPath: string, key: string): Promise<string>;
  /** Signed upload url + public url in the brand bucket (logos, fonts, songs...). */
  createBrandUploadUrl(key: string, contentType: string): Promise<{ uploadUrl: string; url: string }>;
}

/** The packages/ai surface (see docs/decisions.md for the signatures). */
export interface Ai {
  questToCriteria(text: string): Promise<Criterion[]>;
  /** opts.signal aborts when the job times out (packages/ai may ignore it). */
  analyzeClip(
    filePath: string,
    quest: Quest,
    submissionId: string,
    opts?: { signal?: AbortSignal },
  ): Promise<Analysis>;
  rankClips(analyses: Analysis[], quest: Quest): Promise<string[]>;
  buildTimeline(
    quest: Quest,
    analyses: Analysis[],
    brand: Brand,
    clipUrls: Record<string, string>,
  ): Promise<Timeline>;
  /** The Editor agent: reworks a drafted timeline (throws without its key). */
  editCreatively(input: AgentInput, tools?: AgentTools): Promise<AgentResult>;
}

export interface Renderer {
  /** Render a timeline, return the local path of the final mp4. */
  renderCut(timeline: Timeline, opts?: { signal?: AbortSignal }): Promise<string>;
  /** Run `fn` with a way to look at single frames (jpeg) of the video. */
  withStills?<T>(base: Timeline, fn: (still: Still) => Promise<T>): Promise<T>;
}
