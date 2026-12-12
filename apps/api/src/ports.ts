// Small interfaces the routes and the job runner depend on.
// Production: Supabase. Tests and running without keys: in-memory / local.

import type {
  Analysis,
  Brand,
  Criterion,
  Cut,
  CutStatus,
  Quest,
  Submission,
  SubmissionStatus,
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

export interface NewQuest {
  organiserId: string;
  title: string;
  description: string;
  criteria: Criterion[];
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
}

export interface CutPatch {
  status?: CutStatus;
  timeline?: Timeline | null;
  videoUrl?: string | null;
  error?: string | null;
}

export interface Store {
  kind: "supabase" | "memory";
  listUsers(role?: UserRole): Promise<User[]>;
  getUser(id: string): Promise<User | null>;

  listQuests(): Promise<Quest[]>;
  getQuest(id: string): Promise<Quest | null>;
  createQuest(q: NewQuest): Promise<Quest>;
  setBrand(questId: string, brand: Brand): Promise<void>;

  createSubmission(s: NewSubmission): Promise<Submission>;
  getSubmission(id: string): Promise<Submission | null>;
  /** Best score first, unscored last. */
  listQuestSubmissions(questId: string): Promise<Submission[]>;
  /** Newest first. */
  listAttendeeSubmissions(attendeeId: string): Promise<Submission[]>;
  listSubmissionsByStatus(status: SubmissionStatus): Promise<Submission[]>;
  updateSubmission(id: string, patch: SubmissionPatch): Promise<Submission>;

  createCut(questId: string): Promise<Cut>;
  getCut(id: string): Promise<Cut | null>;
  listCuts(questId: string): Promise<Cut[]>;
  listCutsByStatus(status: CutStatus): Promise<Cut[]>;
  updateCut(id: string, patch: CutPatch): Promise<Cut>;
}

export interface Files {
  /** Url the client PUTs the raw file to. */
  createUploadUrl(storagePath: string, contentType: string): Promise<string>;
  /** True when the client finished uploading the file. */
  exists(storagePath: string): Promise<boolean>;
  /** Copy an uploaded clip to a local path (for ffmpeg / Gemini). */
  downloadUpload(storagePath: string, destPath: string, signal?: AbortSignal): Promise<void>;
  /** Playable url for an uploaded clip (signed if the bucket is private). */
  playbackUrl(storagePath: string, expiresInSec: number): Promise<string>;
  /** Upload a rendered mp4, return its public url. */
  uploadRender(localPath: string, key: string): Promise<string>;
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
}

export interface Renderer {
  /** Render a timeline, return the local path of the final mp4. */
  renderCut(timeline: Timeline, opts?: { signal?: AbortSignal }): Promise<string>;
}
