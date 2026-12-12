import { randomUUID } from "node:crypto";
import type { Cut, CutStatus, Quest, Submission, SubmissionStatus, User, UserRole } from "@truegc/contracts";
import type { CutPatch, NewQuest, NewSubmission, Store, SubmissionPatch } from "../ports.ts";
import { DEFAULT_ORGANISER_ID } from "../ports.ts";
import { notFound } from "../errors.ts";

const now = () => new Date().toISOString();
const byNewest = (a: { createdAt: string }, b: { createdAt: string }) =>
  b.createdAt.localeCompare(a.createdAt);

export function byScore(a: Submission, b: Submission): number {
  if (a.score === null && b.score === null) return byNewest(a, b);
  if (a.score === null) return 1;
  if (b.score === null) return -1;
  return b.score - a.score;
}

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
  const quests = new Map<string, Quest>();
  const subs = new Map<string, Submission>();
  const cuts = new Map<string, Cut>();
  const clone = <T>(x: T): T => structuredClone(x);

  return {
    kind: "memory",
    async listUsers(role?: UserRole) {
      return [...users.values()].filter((u) => !role || u.role === role).map(clone);
    },
    async getUser(id) {
      const u = users.get(id);
      return u ? clone(u) : null;
    },

    async listQuests() {
      return [...quests.values()].sort(byNewest).map(clone);
    },
    async getQuest(id) {
      const q = quests.get(id);
      return q ? clone(q) : null;
    },
    async createQuest(q: NewQuest) {
      const quest: Quest = { id: randomUUID(), ...q, brand: null, createdAt: now() };
      quests.set(quest.id, quest);
      return clone(quest);
    },
    async setBrand(questId, brand) {
      const q = quests.get(questId);
      if (!q) throw notFound("quest");
      q.brand = clone(brand);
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

    async createCut(questId) {
      const cut: Cut = {
        id: randomUUID(),
        questId,
        status: "RENDERING",
        timeline: null,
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
    async listCutsByStatus(status: CutStatus) {
      return [...cuts.values()].filter((c) => c.status === status).map(clone);
    },
    async updateCut(id, patch: CutPatch) {
      const c = cuts.get(id);
      if (!c) throw notFound("cut");
      Object.assign(c, clone(patch));
      return clone(c);
    },
  };
}
