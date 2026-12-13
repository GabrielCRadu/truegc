// The pictures of an organiser's website that the Editor can design with: its
// icons and share image. Only the address the organiser typed is read, never
// one the model or the footage suggests.

export interface Asset {
  name: string;
  about: string;
  src: string; // data url or http url
  svg?: string; // source, when the picture is an SVG
}

const MAX_HTML = 2_000_000;
const MAX_PICTURE = 700_000;
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i;
const TYPES = /^image\/(svg\+xml|png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon)/;

function publicUrl(raw: string, base?: string): URL {
  const url = new URL(raw, base);
  if (!/^https?:$/.test(url.protocol) || PRIVATE_HOST.test(url.hostname)) throw new Error(`not a public web address: ${url.hostname}`);
  return url;
}

const get = (url: URL, fetchFn: typeof fetch) =>
  fetchFn(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "trueGC" } });

const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag)?.[1];

/** One of the organiser's own uploads (logo, icon), ready for the Editor. */
export async function uploadedPicture(name: string, about: string, url: string, fetchFn: typeof fetch = fetch): Promise<Asset> {
  const res = await get(new URL(url), fetchFn);
  const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (!res.ok || !TYPES.test(type)) throw new Error(`the ${name} is not a picture`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_PICTURE) throw new Error(`the ${name} is larger than 700 KB`);
  return {
    name,
    about,
    src: `data:${type};base64,${bytes.toString("base64")}`,
    ...(type === "image/svg+xml" ? { svg: bytes.toString("utf8") } : {}),
  };
}

export async function siteIcons(website: string, fetchFn: typeof fetch = fetch): Promise<Asset[]> {
  const res = await get(publicUrl(website), fetchFn);
  if (!res.ok) throw new Error(`the website answered ${res.status}`);
  const html = (await res.text()).slice(0, MAX_HTML);
  const base = res.url || website;

  const found: { name: string; about: string; href: string; rank: number }[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = attr(tag, "rel")?.toLowerCase() ?? "";
    const href = attr(tag, "href");
    if (!href || !rel.includes("icon")) continue;
    // Vector first, then the large touch icon, then the biggest size listed.
    const size = Number(/(\d+)x\d+/.exec(attr(tag, "sizes") ?? "")?.[1] ?? 16);
    const rank = /\.svg(\?|$)/i.test(href) ? 10_000 : rel.includes("apple") ? 5_000 : size;
    found.push({ name: "icon", about: "the website's icon", href, rank });
  }
  found.sort((a, b) => b.rank - a.rank);
  if (found.length === 0) found.push({ name: "icon", about: "the website's icon", href: "/favicon.ico", rank: 0 });
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const href = attr(tag, "content");
    if (href && attr(tag, "property") === "og:image") {
      found.push({ name: "share-image", about: "the website's share image", href, rank: 0 });
    }
  }

  const assets: Asset[] = [];
  for (const f of found) {
    if (assets.some((a) => a.name === f.name)) continue;
    try {
      const picture = await get(publicUrl(f.href, base), fetchFn);
      const type = (picture.headers.get("content-type") ?? "").split(";")[0]!.trim();
      if (!picture.ok || !TYPES.test(type)) continue;
      const bytes = Buffer.from(await picture.arrayBuffer());
      if (bytes.length > MAX_PICTURE) continue;
      assets.push({
        name: f.name,
        about: f.about,
        src: `data:${type};base64,${bytes.toString("base64")}`,
        ...(type === "image/svg+xml" ? { svg: bytes.toString("utf8") } : {}),
      });
    } catch {
      // one broken picture does not hide the others
    }
  }
  if (assets.length === 0) throw new Error("no usable icon or share image there");
  return assets;
}
