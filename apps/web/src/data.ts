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

/** A submission the file of which never arrived is not a clip yet. */
export const clipsOf = (d: CampaignData) => d.subs.flat().filter((s) => s.status !== "UPLOADED");
