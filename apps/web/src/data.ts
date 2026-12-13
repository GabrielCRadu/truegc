import type { Campaign, Cut, Submission } from "@truegc/contracts";
import { api } from "./api";

export interface CampaignData {
  campaign: Campaign;
  /** One list per quest, same order as campaign.quests. */
  subs: Submission[][];
  /** Newest first. */
  cuts: Cut[];
}

export async function loadCampaign(campaign: Campaign): Promise<CampaignData> {
  const [subs, cuts] = await Promise.all([
    Promise.all(campaign.quests.map((q) => api.submissions(q.id))),
    api.cuts(campaign.id),
  ]);
  return { campaign, subs, cuts };
}

export const loadAll = async () => Promise.all((await api.campaigns()).map(loadCampaign));

/** The picture a campaign page takes its ambient light from: its cover, else the thumbnail of a cut. */
export const ambientOf = (campaign: Campaign, cuts: Cut[] = []) => campaign.coverUrl ?? cuts.find((c) => c.timeline?.thumbnail)?.timeline?.thumbnail?.url ?? null;

/** A submission the file of which never arrived is not a clip yet. */
export const clipsOf = (d: CampaignData) => d.subs.flat().filter((s) => s.status !== "UPLOADED");

export interface WantedClip {
  submissionId: string;
  startSec?: number;
  endSec?: number;
  caption?: string | null;
}

/** A new cut with these clips per quest id, then render it. Earlier versions stay. */
export async function renderVersion(campaignId: string, wanted: Record<string, WantedClip | undefined>): Promise<Cut> {
  let draft = await api.draftCut(campaignId);
  for (const [i, clip] of draft.timeline!.clips.entries()) {
    const want = clip.questId ? wanted[clip.questId] : undefined;
    if (want) draft = await api.swap(draft.id, i, want);
  }
  await api.render(draft.id);
  return draft;
}
