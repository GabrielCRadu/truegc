import type { SupabaseClient } from "@supabase/supabase-js";
import type { Brand, Cut, CutStatus, Quest, Submission, SubmissionStatus, User, UserRole } from "@truegc/contracts";
import type { CutPatch, NewQuest, NewSubmission, Store, SubmissionPatch } from "../ports.ts";
import { ApiError, notFound } from "../errors.ts";

// Row shapes (snake_case) -> contract types (camelCase).

type Row = Record<string, any>;

// Returns the row data untyped; the to* mappers give it a shape.
function must(res: { data: unknown; error: { message: string } | null }, what: string): any {
  if (res.error) throw new ApiError(500, `db ${what}: ${res.error.message}`);
  return res.data;
}

function toBrand(r: Row | null | undefined): Brand | null {
  if (!r) return null;
  return {
    ...(r.logo_url ? { logoUrl: r.logo_url } : {}),
    primaryColor: r.primary_color,
    accentColor: r.accent_color,
    font: r.font,
    ctaText: r.cta_text,
  };
}

function toQuest(r: Row): Quest {
  const brandRow = Array.isArray(r.brands) ? r.brands[0] : r.brands;
  return {
    id: r.id,
    organiserId: r.organiser_id,
    title: r.title,
    description: r.description,
    criteria: r.criteria ?? [],
    brand: toBrand(brandRow),
    createdAt: r.created_at,
  };
}

function toSubmission(r: Row): Submission {
  return {
    id: r.id,
    questId: r.quest_id,
    attendeeId: r.attendee_id,
    status: r.status,
    storagePath: r.storage_path,
    score: r.score,
    brandSafe: r.brand_safe,
    rejectReason: r.reject_reason,
    analysis: r.analysis,
    createdAt: r.created_at,
  };
}

function toCut(r: Row): Cut {
  return {
    id: r.id,
    questId: r.quest_id,
    status: r.status,
    timeline: r.timeline,
    videoUrl: r.video_url,
    error: r.error,
    createdAt: r.created_at,
  };
}

function submissionPatchRow(p: SubmissionPatch): Row {
  const row: Row = { updated_at: new Date().toISOString() };
  if (p.status !== undefined) row.status = p.status;
  if (p.score !== undefined) row.score = p.score;
  if (p.brandSafe !== undefined) row.brand_safe = p.brandSafe;
  if (p.rejectReason !== undefined) row.reject_reason = p.rejectReason;
  if (p.analysis !== undefined) row.analysis = p.analysis;
  return row;
}

function cutPatchRow(p: CutPatch): Row {
  const row: Row = { updated_at: new Date().toISOString() };
  if (p.status !== undefined) row.status = p.status;
  if (p.timeline !== undefined) row.timeline = p.timeline;
  if (p.videoUrl !== undefined) row.video_url = p.videoUrl;
  if (p.error !== undefined) row.error = p.error;
  return row;
}

const QUEST_SELECT = "*, brands(*)";

export function createSupabaseStore(db: SupabaseClient): Store {
  return {
    kind: "supabase",
    async listUsers(role?: UserRole) {
      let q = db.from("users").select("id, role, name").order("name");
      if (role) q = q.eq("role", role);
      return must(await q, "users") as User[];
    },
    async getUser(id) {
      return must(await db.from("users").select("id, role, name").eq("id", id).maybeSingle(), "user") as User | null;
    },

    async listQuests() {
      const rows = must(
        await db.from("quests").select(QUEST_SELECT).order("created_at", { ascending: false }),
        "quests",
      );
      return (rows as Row[]).map(toQuest);
    },
    async getQuest(id) {
      const r = must(await db.from("quests").select(QUEST_SELECT).eq("id", id).maybeSingle(), "quest");
      return r ? toQuest(r as Row) : null;
    },
    async createQuest(q: NewQuest) {
      const r = must(
        await db
          .from("quests")
          .insert({
            organiser_id: q.organiserId,
            title: q.title,
            description: q.description,
            criteria: q.criteria,
          })
          .select(QUEST_SELECT)
          .single(),
        "create quest",
      );
      return toQuest(r as Row);
    },
    async setBrand(questId, brand) {
      must(
        await db.from("brands").upsert({
          quest_id: questId,
          logo_url: brand.logoUrl ?? null,
          primary_color: brand.primaryColor,
          accent_color: brand.accentColor,
          font: brand.font,
          cta_text: brand.ctaText,
          updated_at: new Date().toISOString(),
        }),
        "set brand",
      );
    },

    async createSubmission(s: NewSubmission) {
      const r = must(
        await db
          .from("submissions")
          .insert({
            id: s.id,
            quest_id: s.questId,
            attendee_id: s.attendeeId,
            storage_path: s.storagePath,
            status: "UPLOADED",
          })
          .select()
          .single(),
        "create submission",
      );
      return toSubmission(r as Row);
    },
    async getSubmission(id) {
      const r = must(await db.from("submissions").select().eq("id", id).maybeSingle(), "submission");
      return r ? toSubmission(r as Row) : null;
    },
    async listQuestSubmissions(questId) {
      const rows = must(
        await db
          .from("submissions")
          .select()
          .eq("quest_id", questId)
          .order("score", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false }),
        "submissions",
      );
      return (rows as Row[]).map(toSubmission);
    },
    async listAttendeeSubmissions(attendeeId) {
      const rows = must(
        await db
          .from("submissions")
          .select()
          .eq("attendee_id", attendeeId)
          .order("created_at", { ascending: false }),
        "submissions",
      );
      return (rows as Row[]).map(toSubmission);
    },
    async listSubmissionsByStatus(status: SubmissionStatus) {
      const rows = must(await db.from("submissions").select().eq("status", status), "submissions");
      return (rows as Row[]).map(toSubmission);
    },
    async updateSubmission(id, patch) {
      const r = must(
        await db.from("submissions").update(submissionPatchRow(patch)).eq("id", id).select().maybeSingle(),
        "update submission",
      );
      if (!r) throw notFound("submission");
      return toSubmission(r as Row);
    },

    async createCut(questId) {
      const r = must(await db.from("cuts").insert({ quest_id: questId }).select().single(), "create cut");
      return toCut(r as Row);
    },
    async getCut(id) {
      const r = must(await db.from("cuts").select().eq("id", id).maybeSingle(), "cut");
      return r ? toCut(r as Row) : null;
    },
    async listCuts(questId) {
      const rows = must(
        await db.from("cuts").select().eq("quest_id", questId).order("created_at", { ascending: false }),
        "cuts",
      );
      return (rows as Row[]).map(toCut);
    },
    async listCutsByStatus(status: CutStatus) {
      const rows = must(await db.from("cuts").select().eq("status", status), "cuts");
      return (rows as Row[]).map(toCut);
    },
    async updateCut(id, patch) {
      const r = must(
        await db.from("cuts").update(cutPatchRow(patch)).eq("id", id).select().maybeSingle(),
        "update cut",
      );
      if (!r) throw notFound("cut");
      return toCut(r as Row);
    },
  };
}
