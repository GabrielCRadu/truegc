import { randomUUID } from "node:crypto";
import type {
  BrandAsset,
  BrandKit,
  Campaign,
  Cut,
  CutStatus,
  Quest,
  Submission,
  SubmissionStatus,
  Terms,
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
  QuestPatch,
  Store,
  SubmissionPatch,
} from "../ports.ts";
import { DEFAULT_ORGANISER_ID } from "../ports.ts";
import { notFound } from "../errors.ts";
import { sortCampaignQuests } from "../campaign-rules.ts";

const now = () => new Date().toISOString();
const byNewest = (a: { createdAt: string }, b: { createdAt: string }) =>
  b.createdAt.localeCompare(a.createdAt);

export function byScore(a: Submission, b: Submission): number {
  if (a.score === null && b.score === null) return byNewest(a, b);
  if (a.score === null) return 1;
  if (b.score === null) return -1;
  return b.score - a.score;
}

type CampaignRow = Omit<Campaign, "quests">;
type BrandKitRow = Omit<BrandKit, "assets">;
type AssetRow = BrandAsset & { organiserId: string };

/** In-memory store with the same demo users as the seed script. */
export function createMemoryStore(): Store {
  const users = new Map<string, User>(
    [
      { id: DEFAULT_ORGANISER_ID, role: "organiser", name: "Demo Organiser" },
      { id: "00000000-0000-0000-0000-000000000101", role: "attendee", name: "Ana" },
      { id: "00000000-0000-0000-0000-000000000102", role: "attendee", name: "Mihai" },
      { id: "00000000-0000-0000-0000-000000000103", role: "attendee", name: "Ioana" },
    ].map((u) => [u.id, u as User]),
  );
  const accounts = new Map<string, string>(); // email -> user id
  const quests = new Map<string, Quest>();
  const subs = new Map<string, Submission>();
  const cuts = new Map<string, Cut>();
  const approvedAt = new Map<string, string>();
  const campaigns = new Map<string, CampaignRow>();
  const kits = new Map<string, BrandKitRow>();
  const assets = new Map<string, AssetRow>();
  const clone = <T>(x: T): T => structuredClone(x);

  const assemble = (c: CampaignRow, publishedOnly = false): Campaign => {
    const qs = [...quests.values()].filter(
      (q) => q.campaignId === c.id && (!publishedOnly || q.status === "PUBLISHED"),
    );
    return clone({ ...c, quests: sortCampaignQuests(qs) });
  };

  const kitAssets = (organiserId: string): BrandAsset[] =>
    [...assets.values()]
      .filter((a) => a.organiserId === organiserId)
      .sort(byNewest)
      .map(({ organiserId: _o, ...a }) => clone(a));

  return {
    kind: "memory",
    async listUsers(role?: UserRole) {
      return [...users.values()].filter((u) => !role || u.role === role).map(clone);
    },
    async getUser(id) {
      const u = users.get(id);
      return u ? clone(u) : null;
    },
    async signIn(email, name) {
      const known = users.get(accounts.get(email) ?? "");
      if (known) return clone(known);
      const user: User = { id: randomUUID(), role: "attendee", name };
      users.set(user.id, user);
      accounts.set(email, user.id);
      return clone(user);
    },
    async acceptTerms(userId) {
      if (!users.has(userId)) throw notFound("user");
    },

    async listQuests() {
      return [...quests.values()].sort(byNewest).map(clone);
    },
    async getQuest(id) {
      const q = quests.get(id);
      return q ? clone(q) : null;
    },
    async createQuest(q: NewQuest) {
      const quest: Quest = {
        campaignId: null,
        role: null,
        position: 0,
        status: "PUBLISHED",
        visible: null,
        said: null,
        vibe: null,
        avoid: null,
        referenceVideoUrl: null,
        ...q,
        id: randomUUID(),
        brand: null,
        createdAt: now(),
      };
      quests.set(quest.id, quest);
      return clone(quest);
    },
    async setBrand(questId, brand) {
      const q = quests.get(questId);
      if (!q) throw notFound("quest");
      q.brand = clone(brand);
    },
    async updateQuest(id, patch: QuestPatch) {
      const q = quests.get(id);
      if (!q) throw notFound("quest");
      Object.assign(q, clone(patch));
      return clone(q);
    },
    async deleteQuest(id) {
      quests.delete(id);
    },

    async createCampaign(c: NewCampaign) {
      const row: CampaignRow = { ...clone(c), id: randomUUID(), stage: "DRAFT", createdAt: now() };
      campaigns.set(row.id, row);
      return assemble(row);
    },
    async getCampaign(id, opts) {
      const c = campaigns.get(id);
      return c ? assemble(c, opts?.publishedOnly) : null;
    },
    async listCampaigns(q: CampaignQuery = {}) {
      return [...campaigns.values()]
        .filter((c) => (!q.organiserId || c.organiserId === q.organiserId) && (!q.stage || c.stage === q.stage))
        .sort(byNewest)
        .map((c) => assemble(c, q.publishedOnly));
    },
    async updateCampaign(id, patch: CampaignPatch) {
      const c = campaigns.get(id);
      if (!c) throw notFound("campaign");
      Object.assign(c, clone(patch));
      return assemble(c);
    },

    async getTerms(lang) {
      // Placeholder for tests and keyless runs; the real text is in the database.
      const t: Terms = { version: "test", lang, title: "Terms", agree: "I agree", points: ["Test terms."] };
      return lang === "ro" || lang === "en" ? t : null;
    },

    async getBrandKit(organiserId) {
      const k = kits.get(organiserId);
      return k ? { ...clone(k), assets: kitAssets(organiserId) } : null;
    },
    async saveBrandKit(organiserId, patch: BrandKitPatch) {
      const current: BrandKitRow = kits.get(organiserId) ?? {
        organiserId,
        logoUrl: null,
        primaryColor: "#1F3AFF",
        accentColor: "#FF7A1A",
        palette: [],
        font: "Bricolage Grotesque",
        fontUrl: null,
      };
      const next = { ...current, ...clone(patch), organiserId };
      kits.set(organiserId, next);
      return { ...clone(next), assets: kitAssets(organiserId) };
    },
    async addBrandAsset(organiserId, a) {
      const row: AssetRow = { ...a, id: randomUUID(), organiserId, createdAt: now() };
      assets.set(row.id, row);
      const { organiserId: _o, ...asset } = row;
      return clone(asset);
    },
    async getBrandAsset(id) {
      const a = assets.get(id);
      if (!a) return null;
      const { organiserId: _o, ...asset } = a;
      return clone(asset);
    },
    async deleteBrandAsset(organiserId, id) {
      if (assets.get(id)?.organiserId === organiserId) assets.delete(id);
    },

    async createSubmission(s: NewSubmission) {
      const sub: Submission = {
        ...s,
        status: "UPLOADED",
        score: null,
        brandSafe: null,
        rejectReason: null,
        analysis: null,
        createdAt: now(),
      };
      subs.set(sub.id, sub);
      return clone(sub);
    },
    async getSubmission(id) {
      const s = subs.get(id);
      return s ? clone(s) : null;
    },
    async listQuestSubmissions(questId) {
      return [...subs.values()].filter((s) => s.questId === questId).sort(byScore).map(clone);
    },
    async listAttendeeSubmissions(attendeeId) {
      return [...subs.values()].filter((s) => s.attendeeId === attendeeId).sort(byNewest).map(clone);
    },
    async listSubmissionsByStatus(status: SubmissionStatus) {
      return [...subs.values()].filter((s) => s.status === status).map(clone);
    },
    async updateSubmission(id, patch: SubmissionPatch) {
      const s = subs.get(id);
      if (!s) throw notFound("submission");
      Object.assign(s, clone(patch));
      return clone(s);
    },

    async createCut(input: string | NewCut) {
      const n: NewCut = typeof input === "string" ? { questId: input } : input;
      const cut: Cut = {
        id: randomUUID(),
        questId: n.questId,
        campaignId: n.campaignId ?? null,
        status: n.status ?? "RENDERING",
        timeline: n.timeline ? clone(n.timeline) : null,
        videoUrl: null,
        error: null,
        createdAt: now(),
      };
      cuts.set(cut.id, cut);
      return clone(cut);
    },
    async getCut(id) {
      const c = cuts.get(id);
      return c ? clone(c) : null;
    },
    async listCuts(questId) {
      return [...cuts.values()].filter((c) => c.questId === questId).sort(byNewest).map(clone);
    },
    async listCampaignCuts(campaignId) {
      return [...cuts.values()].filter((c) => c.campaignId === campaignId).sort(byNewest).map(clone);
    },
    async listApprovedCuts() {
      return [...cuts.values()]
        .filter((c) => c.status === "APPROVED" && c.campaignId && approvedAt.has(c.id))
        .map((c) => ({ ...clone(c), approvedAt: approvedAt.get(c.id)! }))
        .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
    },
    async listCutsByStatus(status: CutStatus) {
      return [...cuts.values()].filter((c) => c.status === status).map(clone);
    },
    async updateCut(id, patch: CutPatch) {
      const c = cuts.get(id);
      if (!c) throw notFound("cut");
      const { approvedAt: at, ...rest } = clone(patch);
      if (at) approvedAt.set(id, at);
      else if (at === null) approvedAt.delete(id);
      Object.assign(c, rest);
      return clone(c);
    },
  };
}
