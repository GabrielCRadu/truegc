import { api } from "./api";
import type { BrandSourceValue } from "./BrandSource";

/** Uploads what was picked and returns the campaign settings for it. */
export async function brandSettings(v: BrandSourceValue, saved: string[] = []) {
  const site = v.website.trim();
  return {
    brandSource: v.brandSource,
    website: site && !/^https?:\/\//i.test(site) ? `https://${site}` : site || null,
    ...(v.manual ? { manualUrl: await api.uploadFile("reference", v.manual) } : {}),
    ...(v.icon ? { iconUrl: await api.uploadFile("logo", v.icon) } : {}),
    ...(v.stories?.length ? { references: [...saved, ...(await Promise.all(v.stories.map((f) => api.uploadFile("reference", f))))].slice(-6) } : {}),
  };
}
