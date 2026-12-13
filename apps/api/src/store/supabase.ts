import type { SupabaseClient } from "@supabase/supabase-js";
import { placeHolders } from "../quest-limits.ts";
import type {
  Brand,
  BrandAsset,
  BrandKit,
  Campaign,
  Cut,
  CutStatus,
  Quest,
  Submission,
  SubmissionStatus,
  User,
  UserRole,
} from "@truegc/contracts";
import type {
  BrandKitPatch,
  CampaignPatch,
  CampaignQuery,
  CutPatch,
  NewCampaign,
  NewCut,
  NewQuest,
  NewSubmission,
  QuestFields,
  QuestPatch,
  Store,
  SubmissionPatch,
} from "../ports.ts";
import { sortCampaignQuests } from "../campaign-rules.ts";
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
    campaignId: r.campaign_id ?? null,
    role: r.role ?? null,
    position: r.position ?? 0,
    status: r.status ?? "PUBLISHED",
    visible: r.visible ?? null,
    said: r.said ?? null,
    vibe: r.vibe ?? null,
    avoid: r.avoid ?? null,
    referenceVideoUrl: r.reference_video_url ?? null,
    durationMin: r.duration_min ?? null,
    closesAt: r.closes_at ?? null,
    spots: r.spots ?? null,
    taken: placeHolders(((r.submissions ?? []) as Row[]).map((s) => ({ attendeeId: s.attendee_id, status: s.status, createdAt: s.created_at }))).size,
  };
}

function questFieldsRow(q: QuestFields & { title?: string; description?: string; criteria?: unknown }): Row {
  const row: Row = {};
  const map: [keyof typeof q, string][] = [
    ["title", "title"],
    ["description", "description"],
    ["criteria", "criteria"],
    ["campaignId", "campaign_id"],
    ["role", "role"],
    ["position", "position"],
    ["status", "status"],
    ["visible", "visible"],
    ["said", "said"],
    ["vibe", "vibe"],
    ["avoid", "avoid"],
    ["referenceVideoUrl", "reference_video_url"],
    ["durationMin", "duration_min"],
    ["closesAt", "closes_at"],
    ["spots", "spots"],
  ];
  for (const [k, col] of map) if (q[k] !== undefined) row[col] = q[k];
  return row;
}

function toCampaign(r: Row, publishedOnly = false): Campaign {
  const qs = ((r.quests ?? []) as Row[]).map(toQuest).filter((q) => !publishedOnly || q.status === "PUBLISHED");
  return {
    id: r.id,
    organiserId: r.organiser_id,
    name: r.name,
    type: r.type,
    coverUrl: r.cover_url,
    stage: r.stage,
    settings: r.settings,
    quests: sortCampaignQuests(qs),
    createdAt: r.created_at,
  };
}

function toAsset(r: Row): BrandAsset {
  return { id: r.id, kind: r.kind, name: r.name, url: r.url, createdAt: r.created_at };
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
    fileDeleted: r.file_deleted ?? false,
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
    campaignId: r.campaign_id ?? null,
  };
}

function submissionPatchRow(p: SubmissionPatch): Row {
  const row: Row = { updated_at: new Date().toISOString() };
  if (p.status !== undefined) row.status = p.status;
  if (p.score !== undefined) row.score = p.score;
  if (p.brandSafe !== undefined) row.brand_safe = p.brandSafe;
  if (p.rejectReason !== undefined) row.reject_reason = p.rejectReason;
  if (p.analysis !== undefined) row.analysis = p.analysis;
  if (p.fileDeleted !== undefined) row.file_deleted = p.fileDeleted;
  return row;
}

function cutPatchRow(p: CutPatch): Row {
  const row: Row = { updated_at: new Date().toISOString() };
  if (p.approvedAt !== undefined) row.approved_at = p.approvedAt;
  if (p.status !== undefined) row.status = p.status;
  if (p.timeline !== undefined) row.timeline = p.timeline;
  if (p.videoUrl !== undefined) row.video_url = p.videoUrl;
  if (p.error !== undefined) row.error = p.error;
  return row;
}

const HOLDERS = "submissions(attendee_id, status, created_at)";
const QUEST_SELECT = `*, brands(*), ${HOLDERS}`;
const CAMPAIGN_SELECT = `*, quests(*, ${HOLDERS})`;

function toKit(r: Row): Omit<BrandKit, "assets"> {
  return {
    organiserId: r.organiser_id,
    logoUrl: r.logo_url,
    primaryColor: r.primary_color,
    accentColor: r.accent_color,
    palette: r.palette ?? [],
    font: r.font,
    fontUrl: r.font_url,
  };
}

export function createSupabaseStore(db: SupabaseClient): Store {
  const listAssets = async (organiserId: string): Promise<BrandAsset[]> =>
    (
      must(
        await db.from("brand_assets").select().eq("organiser_id", organiserId).order("created_at", { ascending: false }),
        "assets",
      ) as Row[]
    ).map(toAsset);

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
    async signIn(email, name, termsVersion) {
      const terms = { terms_version: termsVersion, terms_accepted_at: new Date().toISOString() };
      const known = must(await db.from("users").select("id, role, name").eq("email", email).maybeSingle(), "account");
      if (known) {
        must(await db.from("users").update(terms).eq("id", known.id), "accept terms");
        return known as User;
      }
      return must(
        await db.from("users").insert({ role: "attendee", name, email, ...terms }).select("id, role, name").single(),
        "create account",
      ) as User;
    },
    async acceptTerms(userId, termsVersion) {
      const row = { terms_version: termsVersion, terms_accepted_at: new Date().toISOString() };
      const r = must(await db.from("users").update(row).eq("id", userId).select("id").maybeSingle(), "accept terms");
      if (!r) throw notFound("user");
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
            ...questFieldsRow(q),
          })
          .select(QUEST_SELECT)
          .single(),
        "create quest",
      );
      return toQuest(r as Row);
    },
    async updateQuest(id, patch: QuestPatch) {
      const r = must(
        await db.from("quests").update(questFieldsRow(patch)).eq("id", id).select(QUEST_SELECT).maybeSingle(),
        "update quest",
      );
      if (!r) throw notFound("quest");
      return toQuest(r as Row);
    },
    async deleteQuest(id) {
      must(await db.from("quests").delete().eq("id", id), "delete quest");
    },

    async createCampaign(c: NewCampaign) {
      const r = must(
        await db
          .from("campaigns")
          .insert({ organiser_id: c.organiserId, name: c.name, type: c.type, cover_url: c.coverUrl, settings: c.settings })
          .select(CAMPAIGN_SELECT)
          .single(),
        "create campaign",
      );
      return toCampaign(r);
    },
    async getCampaign(id, opts) {
      const r = must(await db.from("campaigns").select(CAMPAIGN_SELECT).eq("id", id).maybeSingle(), "campaign");
      return r ? toCampaign(r, opts?.publishedOnly) : null;
    },
    async listCampaigns(q: CampaignQuery = {}) {
      let query = db.from("campaigns").select(CAMPAIGN_SELECT).order("created_at", { ascending: false });
      if (q.organiserId) query = query.eq("organiser_id", q.organiserId);
      if (q.stage) query = query.eq("stage", q.stage);
      return (must(await query, "campaigns") as Row[]).map((r) => toCampaign(r, q.publishedOnly));
    },
    async updateCampaign(id, patch: CampaignPatch) {
      const row: Row = { updated_at: new Date().toISOString() };
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.coverUrl !== undefined) row.cover_url = patch.coverUrl;
      if (patch.settings !== undefined) row.settings = patch.settings;
      if (patch.stage !== undefined) row.stage = patch.stage;
      const r = must(
        await db.from("campaigns").update(row).eq("id", id).select(CAMPAIGN_SELECT).maybeSingle(),
        "update campaign",
      );
      if (!r) throw notFound("campaign");
      return toCampaign(r);
    },

    async getTerms(lang) {
      const r = must(
        await db
          .from("terms")
          .select("version, lang, title, agree, points")
          .eq("lang", lang)
          .order("published_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        "terms",
      );
      return r ?? null;
    },

    async getBrandKit(organiserId) {
      const k = must(await db.from("brand_kits").select().eq("organiser_id", organiserId).maybeSingle(), "brand kit");
      if (!k) return null;
      return { ...toKit(k), assets: await listAssets(organiserId) };
    },
    async saveBrandKit(organiserId, patch: BrandKitPatch) {
      const row: Row = { organiser_id: organiserId, updated_at: new Date().toISOString() };
      if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl;
      if (patch.primaryColor !== undefined) row.primary_color = patch.primaryColor;
      if (patch.accentColor !== undefined) row.accent_color = patch.accentColor;
      if (patch.palette !== undefined) row.palette = patch.palette;
      if (patch.font !== undefined) row.font = patch.font;
      if (patch.fontUrl !== undefined) row.font_url = patch.fontUrl;
      const k = must(await db.from("brand_kits").upsert(row).select().single(), "save brand kit");
      return { ...toKit(k), assets: await listAssets(organiserId) };
    },
    async addBrandAsset(organiserId, a) {
      const r = must(
        await db.from("brand_assets").insert({ organiser_id: organiserId, ...a }).select().single(),
        "add asset",
      );
      return toAsset(r);
    },
    async getBrandAsset(id) {
      const r = must(await db.from("brand_assets").select().eq("id", id).maybeSingle(), "asset");
      return r ? toAsset(r) : null;
    },
    async deleteBrandAsset(organiserId, id) {
      must(await db.from("brand_assets").delete().eq("id", id).eq("organiser_id", organiserId), "delete asset");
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

    async createCut(input: string | NewCut) {
      const n: NewCut = typeof input === "string" ? { questId: input } : input;
      const row: Row = { quest_id: n.questId };
      if (n.campaignId) row.campaign_id = n.campaignId;
      if (n.status) row.status = n.status;
      if (n.timeline) row.timeline = n.timeline;
      const r = must(await db.from("cuts").insert(row).select().single(), "create cut");
      return toCut(r as Row);
    },
    async listCampaignCuts(campaignId) {
      const rows = must(
        await db.from("cuts").select().eq("campaign_id", campaignId).order("created_at", { ascending: false }),
        "campaign cuts",
      );
      return (rows as Row[]).map(toCut);
    },
    async listApprovedCuts() {
      const rows = must(
        await db
          .from("cuts")
          .select()
          .eq("status", "APPROVED")
          .not("campaign_id", "is", null)
          .not("approved_at", "is", null)
          .order("approved_at", { ascending: false })
          .limit(100),
        "approved cuts",
      );
      return (rows as Row[]).map((r) => ({ ...toCut(r), approvedAt: r.approved_at as string }));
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
